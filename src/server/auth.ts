import "server-only";
import { createHash, randomBytes, randomInt, scrypt as scryptCallback, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { q, q1, run, tolerateMissingColumn, tolerateMissingTable, touchMember, tx } from "@/server/db";
import { isBlocked, memberBlocked } from "@/server/blocklist";
import type { ClientInfo } from "@/server/request";

/**
 * Member accounts, as the original member app kept them (same `users`, `sessions` and
 * `login_attempts` tables, same scrypt password format), so members copied from the old database
 * sign in with the passwords they had.
 */

const SCRYPT: ScryptOptions = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEYLEN = 32;

function scrypt(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => scryptCallback(password, salt, KEYLEN, SCRYPT, (err, key) => (err ? reject(err) : resolve(key))));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt);
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, saltB64, keyB64] = stored.split("$");
  if (alg !== "scrypt" || !saltB64 || !keyB64) {
    await scrypt(password, randomBytes(16)); // keep timing similar for unusable hashes
    return false;
  }
  const expected = Buffer.from(keyB64, "base64url");
  const actual = await scrypt(password, Buffer.from(saltB64, "base64url"));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/* ---------- sessions ---------- */

export const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-wmg_session" : "wmg_session";
export const SESSION_TTL = 30 * 86_400_000;
/** The referral code a /r/<code> link remembers for the sign-up that follows (30 days). */
export const REF_COOKIE = "wmg_ref";
/** The campaign link a visitor followed last (app/c/[code]), remembered for 30 days for the sign-up that follows. */
export const CAMPAIGN_COOKIE = "wmg_campaign";
/** A campaign link's code, as the back office makes them (its domain/campaigns.ts): 2 to 24 capitals, digits and inner dashes. */
export const CAMPAIGN_CODE = /^[A-Z0-9][A-Z0-9-]{0,22}[A-Z0-9]$/;
const TOUCH_EVERY = 5 * 60_000;
/** How long a device that lost its session can still be told why. */
const END_KEPT = 35 * 86_400_000;

export type SessionEnd = "revoked" | "replaced" | "idle";

async function endSessions(where: string, args: unknown[], reason: SessionEnd, now: number, byIp: string | null = null) {
  await tolerateMissingTable(
    () =>
      run(
        `INSERT IGNORE INTO session_ends (token_hash, user_id, reason, ended_at, by_ip) SELECT token_hash, user_id, ?, ?, ? FROM sessions WHERE ${where}`,
        reason,
        now,
        byIp,
        ...args,
      ),
    undefined,
  );
  return (await run(`DELETE FROM sessions WHERE ${where}`, ...args)).changes;
}

/**
 * Sign a member in on this device. One live session per account: the others end ("replaced"), so a
 * shared or stolen password cannot keep two devices in at once.
 */
export async function createSession(userId: number, client: ClientInfo, now = Date.now()) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = now + SESSION_TTL;
  await tx(async () => {
    await q1("SELECT id FROM users WHERE id = ? FOR UPDATE", userId);
    await endSessions("user_id = ?", [userId], "replaced", now, client.ip);
    await run(
      "INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)",
      sha256(token),
      userId,
      now,
      expiresAt,
      now,
      client.ip,
      client.userAgent?.slice(0, 255) ?? null,
    );
    await run("UPDATE users SET last_login_at = ?, last_ip = ? WHERE id = ?", now, client.ip, userId);
  });
  return { token, expiresAt };
}

/** The member behind a session token, or null (expired, ended, suspended, closed, not a member). */
export async function memberIdFromToken(token: string | undefined, now = Date.now()): Promise<number | null> {
  if (!token || token.length > 100) return null;
  const hash = sha256(token);
  const row = await q1<{ id: number; status: string; role: string; last_seen_at: number }>(
    `SELECT u.id, u.status, u.role, s.last_seen_at FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
    hash,
    now,
  );
  if (!row || row.role !== "member" || row.status !== "active") return null;
  if (now - Number(row.last_seen_at) > TOUCH_EVERY) await run("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?", now, hash);
  return row.id;
}

const SESSION_ENDS: readonly SessionEnd[] = ["revoked", "replaced", "idle"];

/** Why a session token stopped working, when it was ended (signed in elsewhere, signed out by staff) rather than never valid. */
export async function sessionEndReason(token: string): Promise<SessionEnd | null> {
  if (!token || token.length > 100) return null;
  try {
    const row = await tolerateMissingTable(() => q1<{ reason: string }>("SELECT reason FROM session_ends WHERE token_hash = ?", sha256(token)), null);
    return SESSION_ENDS.find((reason) => reason === row?.reason) ?? null;
  } catch (error) {
    // Telling why is a courtesy: it must never stop the page from learning who is signed in.
    console.error("[auth] session end reason:", error);
    return null;
  }
}

export async function revokeSession(token: string) {
  await run("DELETE FROM sessions WHERE token_hash = ?", sha256(token));
}

export async function revokeAllSessions(userId: number, reason: SessionEnd = "revoked", now = Date.now()) {
  await endSessions("user_id = ?", [userId], reason, now);
}

export async function pruneSessions(now = Date.now()) {
  await run("DELETE FROM sessions WHERE expires_at < ?", now);
  await tolerateMissingTable(() => run("DELETE FROM session_ends WHERE ended_at < ?", now - END_KEPT), undefined);
  await run("DELETE FROM login_attempts WHERE at < ?", now - 86_400_000);
}

/* ---------- sign-in log ---------- */

export type AuthEvent = "login" | "login_failed" | "login_locked" | "logout" | "register" | "password_changed";

export async function authLog(event: AuthEvent, userId: number | null, identifier: string | null, client: ClientInfo, now = Date.now()) {
  await run(
    "INSERT INTO auth_log (user_id, identifier, event, ip, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    userId,
    identifier?.slice(0, 100) ?? null,
    event,
    client.ip,
    client.userAgent?.slice(0, 255) ?? null,
    now,
  ).catch(() => undefined);
}

/* ---------- sign-in ---------- */

const LOCK_WINDOW = 15 * 60_000;
const MAX_FAILURES = 5;
const MAX_IP_FAILURES = 30;

/** Milliseconds until this phone (or this address) may try again; 0 when it may now. */
async function lockRemaining(identifier: string, ip: string | null, now: number): Promise<number> {
  const recent = await q<{ at: number }>("SELECT at FROM login_attempts WHERE identifier = ? AND at > ? ORDER BY at", identifier, now - LOCK_WINDOW);
  if (recent.length >= MAX_FAILURES) return Number(recent[recent.length - MAX_FAILURES].at) + LOCK_WINDOW - now;
  if (ip) {
    const fromIp = await q1<{ n: number; first: number | null }>("SELECT COUNT(*) AS n, MIN(at) AS first FROM login_attempts WHERE ip = ? AND at > ?", ip, now - LOCK_WINDOW);
    if (Number(fromIp?.n ?? 0) >= MAX_IP_FAILURES) return Number(fromIp!.first ?? now) + LOCK_WINDOW - now;
  }
  return 0;
}

export type LoginResult =
  | { ok: true; userId: number }
  | { ok: false; error: "locked"; minutes: number }
  | { ok: false; error: "credentials"; left: number }
  | { ok: false; error: "suspended" }
  | { ok: false; error: "blocked" };

export async function checkLogin(phone: string, password: string, client: ClientInfo, now = Date.now()): Promise<LoginResult> {
  const id = phone.trim().slice(0, 20);
  const locked = await lockRemaining(id, client.ip, now);
  if (locked > 0) {
    await authLog("login_locked", null, id, client, now);
    return { ok: false, error: "locked", minutes: Math.ceil(locked / 60_000) };
  }
  const user = await q1<{ id: number; status: string; password_hash: string }>(
    "SELECT id, status, password_hash FROM users WHERE phone = ? AND role = 'member' AND is_simulated = 0",
    id,
  );
  const valid = await verifyPassword(password, user?.password_hash ?? "");
  if (!user || !valid) {
    await run("INSERT INTO login_attempts (identifier, ip, at) VALUES (?, ?, ?)", id, client.ip, now);
    await authLog("login_failed", user?.id ?? null, id, client, now);
    // Counted per phone whether or not it is registered: the number left gives nothing away.
    const failures = Number((await q1<{ n: number }>("SELECT COUNT(*) AS n FROM login_attempts WHERE identifier = ? AND at > ?", id, now - LOCK_WINDOW))?.n ?? 0);
    return { ok: false, error: "credentials", left: Math.max(0, MAX_FAILURES - failures) };
  }
  if (user.status !== "active") return { ok: false, error: "suspended" };
  // A phone, name or bank account on the blocklist: staff signed the member out when they blocked it, and
  // signing in again is refused too (told only once the password is right).
  if (await memberBlocked(user.id)) return { ok: false, error: "blocked" };
  await run("DELETE FROM login_attempts WHERE identifier = ?", id);
  return { ok: true, userId: user.id };
}

/* ---------- registration ---------- */

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

async function newRefCode(): Promise<string> {
  for (;;) {
    let code = "";
    for (let i = 0; i < 6; i++) code += REF_ALPHABET[randomInt(0, REF_ALPHABET.length)];
    if (!(await q1("SELECT 1 FROM users WHERE ref_code = ?", code))) return code;
  }
}

export type RegisterResult = { ok: true; userId: number } | { ok: false; error: "phoneTaken" | "blocked" };

/**
 * A new member: phone and password now; name and bank account when they first withdraw. A referral
 * code links them under the member who invited them (and that member's own referrer, two levels).
 */
export async function registerMember(
  input: { phone: string; password: string; refCode: string | null; sourceId?: number | null },
  now = Date.now(),
): Promise<RegisterResult> {
  if (await q1("SELECT 1 FROM users WHERE phone = ?", input.phone)) return { ok: false, error: "phoneTaken" };
  if (await isBlocked({ phone: input.phone, bankCode: null, bankAccount: null, name: null, bankName: null })) return { ok: false, error: "blocked" };
  const upline = input.refCode
    ? await q1<{ id: number; upline1_id: number | null }>(
        "SELECT id, upline1_id FROM users WHERE ref_code = ? AND role = 'member' AND status = 'active'",
        input.refCode.trim().toUpperCase().slice(0, 12),
      )
    : undefined;
  const passwordHash = await hashPassword(input.password);
  try {
    const refCode = await newRefCode();
    const insert = (withSource: boolean) =>
      run(
        `INSERT INTO users (phone, password_hash, name, ref_code, upline1_id, upline2_id, created_at${withSource ? ", signup_source_id" : ""})
         VALUES (?, ?, '', ?, ?, ?, ?${withSource ? ", ?" : ""})`,
        input.phone,
        passwordHash,
        refCode,
        upline?.id ?? null,
        upline?.upline1_id ?? null,
        now,
        ...(withSource ? [input.sourceId ?? null] : []),
      );
    // The source column comes with the back office's migration 38: before it, the member signs up without one.
    const userId = (
      await insert(input.sourceId != null).catch((error: { errno?: number }) => (error?.errno === 1054 && input.sourceId != null ? insert(false) : Promise.reject(error)))
    ).lastId;
    return { ok: true, userId };
  } catch (error) {
    if ((error as { errno?: number }).errno === 1062) return { ok: false, error: "phoneTaken" };
    throw error;
  }
}

/**
 * Tag a new member with the campaign link they came by, if it still runs (one put away tags no one). Never in
 * the way of the sign-up: before the back office's migration 34 made the table and the column, it does nothing.
 */
export async function tagCampaign(userId: number, code: string): Promise<void> {
  if (!CAMPAIGN_CODE.test(code)) return;
  try {
    await tolerateMissingTable(
      () =>
        tolerateMissingColumn(
          () => run("UPDATE users u JOIN campaigns c ON c.code = ? AND c.archived_at IS NULL SET u.campaign_id = c.id WHERE u.id = ? AND u.campaign_id IS NULL", code, userId),
          undefined,
        ),
      undefined,
    );
  } catch (error) {
    console.error("[campaign] tag failed:", error instanceof Error ? error.message : error);
  }
}

export async function changePassword(userId: number, current: string, next: string): Promise<{ ok: true } | { ok: false; error: "current" | "same" }> {
  const row = await q1<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", userId);
  if (!row || !(await verifyPassword(current, row.password_hash))) return { ok: false, error: "current" };
  if (await verifyPassword(next, row.password_hash)) return { ok: false, error: "same" };
  await run("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?", await hashPassword(next), userId);
  await touchMember(userId);
  return { ok: true };
}
