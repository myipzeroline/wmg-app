import "server-only";
import { randomUUID } from "node:crypto";
import { betLimitKind, loginBetLimit, readBetLimit, type LoginBetLimit } from "@/lib/bet-limits";
import { ambUsername, userIdOf } from "@/lib/game-products";
import {
  SC,
  adjustBalance,
  adjustBets,
  cancelBets,
  cancelTips,
  placeBets,
  placeTips,
  rollback,
  settleBets,
  toBaht,
  toSatang,
  voidSettled,
  winRewards,
  type GameTxn,
  type Outcome,
  type Snapshot,
  type StatusCode,
  type WireTxn,
} from "@/lib/seamless";
import { SITE } from "@/lib/site";
import { ambCurrency, ambLogin, ambPrefix, ambReady } from "@/server/amb";
import { isBlocked } from "@/server/blocklist";
import { insertMany, q, q1, run, tx } from "@/server/db";

/**
 * The games' side of the member's money (AMB SuperAPI, seamless wallet; rules in src/lib/seamless.ts):
 * the aggregator calls back /api/amb/<callback> to read the main balance and to take stakes and pay
 * results from it. Every callback runs in one transaction with the member's row locked, so the balance the
 * provider is told is always the balance that was changed, and concurrent callbacks for one member queue up.
 * Stakes count toward the promotion turnover the moment they are taken. Opening a game asks AMB for a URL.
 *
 * The tables (game_txns, game_moves, game_products, game_catalog) are the back office's (migration 28).
 */

const ENGINE = {
  placeBets,
  settleBets,
  cancelBets,
  adjustBets,
  rollback,
  winRewards,
  placeTips,
  cancelTips,
  voidSettled,
  adjustBalance,
} satisfies Record<string, (s: Snapshot, t: WireTxn[]) => Outcome>;

export type Callback = keyof typeof ENGINE | "checkBalance";
const CALLBACKS = new Set<string>(["checkBalance", ...Object.keys(ENGINE)]);
export const isCallback = (v: string): v is Callback => CALLBACKS.has(v);

const NOT_MIGRATED = new Set([1146, 1054]);
const notMigrated = (error: unknown) => NOT_MIGRATED.has((error as { errno?: number }).errno ?? 0);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 255) => (typeof v === "string" ? v.slice(0, max) : undefined);
const money = (v: unknown) => (v === undefined || v === null ? undefined : typeof v === "number" && Number.isFinite(v) ? toSatang(v) : Number.NaN);

/** The callback's transactions with amounts in satang, or null when the list is unusable. */
function parseTxns(raw: unknown): WireTxn[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 200) return null;
  const out: WireTxn[] = [];
  for (const t of raw) {
    if (!isRecord(t)) return null;
    out.push({
      id: str(t.id, 120),
      refId: str(t.refId, 120),
      roundId: str(t.roundId, 120),
      gameCode: str(t.gameCode, 120),
      playInfo: str(t.playInfo),
      status: str(t.status, 20),
      transactionType: str(t.transactionType, 20),
      betAmount: money(t.betAmount),
      payoutAmount: money(t.payoutAmount),
      amount: money(t.amount),
      isSingleState: t.isSingleState === true,
      skipBalanceUpdate: t.skipBalanceUpdate === true,
    });
  }
  return out;
}

/** Callbacks that put new money into play: refused for suspended, closed, or blocked members. */
const takesNewMoney = (action: Callback, txns: WireTxn[]) =>
  action === "placeBets" || action === "placeTips" || (action === "adjustBalance" && txns.some((t) => t.status === "DEBIT"));

type UserRow = {
  id: number;
  role: string;
  status: string;
  balance: number;
  phone: string | null;
  name: string;
  bank_code: string | null;
  bank_account: string | null;
  bank_name: string | null;
};

type TxnRow = {
  txn_id: string;
  round_id: string | null;
  game_code: string | null;
  play_info: string | null;
  status: GameTxn["status"];
  kind: GameTxn["kind"];
  bet: number;
  debited: number;
  payout: number;
  credited: number;
};

/** The member's stored transactions this callback names: by id, and every one of the rounds it names. */
async function snapshotFor(userId: number, productId: string, txns: WireTxn[], balance: number): Promise<Snapshot> {
  const ids = [...new Set(txns.map((t) => t.refId ?? t.id).filter((v): v is string => !!v))];
  const rounds = [...new Set(txns.map((t) => t.roundId).filter((v): v is string => !!v))];
  const clauses: string[] = [];
  const args: unknown[] = [productId, userId];
  if (ids.length) {
    clauses.push(`txn_id IN (${ids.map(() => "?").join(", ")})`);
    args.push(...ids);
  }
  if (rounds.length) {
    clauses.push(`round_id IN (${rounds.map(() => "?").join(", ")})`);
    args.push(...rounds);
  }
  const rows = clauses.length
    ? await q<TxnRow>(
        `SELECT txn_id, round_id, game_code, play_info, status, kind, bet, debited, payout, credited FROM game_txns
         WHERE product_id = ? AND user_id = ? AND (${clauses.join(" OR ")}) ORDER BY id FOR UPDATE`,
        ...args,
      )
    : [];
  return {
    balance,
    txns: new Map(
      rows.map((r) => [
        r.txn_id,
        {
          txnId: r.txn_id,
          roundId: r.round_id,
          gameCode: r.game_code,
          playInfo: r.play_info,
          status: r.status,
          kind: r.kind,
          bet: Number(r.bet),
          debited: Number(r.debited),
          payout: Number(r.payout),
          credited: Number(r.credited),
        },
      ]),
    ),
  };
}

class Collision extends Error {}

async function persist(userId: number, productId: string, snap: Snapshot, out: Outcome, requestId: string | null, now: number) {
  for (const c of out.changes) {
    if (snap.txns.has(c.txnId)) {
      await run(
        "UPDATE game_txns SET status = ?, bet = ?, debited = ?, payout = ?, credited = ?, updated_at = ? WHERE product_id = ? AND txn_id = ? AND user_id = ?",
        c.status,
        c.bet,
        c.debited,
        c.payout,
        c.credited,
        now,
        productId,
        c.txnId,
        userId,
      );
    } else {
      try {
        await run(
          `INSERT INTO game_txns (user_id, product_id, txn_id, round_id, game_code, play_info, status, kind, bet, debited, payout, credited, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          userId,
          productId,
          c.txnId,
          c.roundId,
          c.gameCode,
          c.playInfo,
          c.status,
          c.kind,
          c.bet,
          c.debited,
          c.payout,
          c.credited,
          now,
          now,
        );
      } catch (error) {
        // The same transaction id already belongs to another member: never touch theirs.
        if ((error as { errno?: number }).errno === 1062) throw new Collision();
        throw error;
      }
    }
  }
  if (out.balanceAfter !== out.balanceBefore) await run("UPDATE users SET balance = ? WHERE id = ?", out.balanceAfter, userId);
  // Stakes count toward the turnover a promotion or prize requires.
  if (out.wagered > 0) await run("UPDATE users SET turnover_required = GREATEST(0, turnover_required - ?) WHERE id = ? AND turnover_required > 0", out.wagered, userId);
  let running = out.balanceBefore;
  const rows = out.moves.map((m) => {
    running += m.amount;
    return [userId, productId, m.txnId, m.action, m.amount, m.shortfall, running, requestId, now];
  });
  if (rows.length)
    await insertMany("game_moves", ["user_id", "product_id", "txn_id", "action", "amount", "shortfall", "balance_after", "request_id", "created_at"], rows);
}

/** Handle one aggregator callback; always answers with a status code the aggregator understands. */
export async function handleCallback(action: Callback, body: unknown, now = Date.now()): Promise<Record<string, unknown>> {
  const b = isRecord(body) ? body : {};
  const productId = str(b.productId, 40) ?? "";
  const currency = str(b.currency, 8) ?? "";
  const username = str(b.username, 40) ?? "";
  const reply = (statusCode: StatusCode, extra: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    statusCode,
    timestampMillis: Date.now(),
    productId,
    currency: currency || ambCurrency(),
    username,
    ...extra,
  });
  if (!/^[A-Za-z0-9_]{1,40}$/.test(productId)) return reply(SC.forbidden);
  if (currency && currency !== ambCurrency()) return reply(SC.forbidden);
  const userId = userIdOf(ambPrefix(), username);
  if (userId === null) return reply(SC.userNotFound);

  try {
    if (action === "checkBalance") {
      const u = await q1<{ balance: number; role: string }>("SELECT balance, role FROM users WHERE id = ?", userId);
      if (!u || u.role !== "member") return reply(SC.userNotFound);
      return reply(SC.ok, { balance: toBaht(Number(u.balance)) });
    }
    const txns = parseTxns(b.txns);
    if (!txns) return reply(SC.forbidden);
    const requestId = str(b.id, 80) ?? null;
    return await tx(async () => {
      const u = await q1<UserRow>(
        "SELECT id, role, status, balance, phone, name, bank_code, bank_account, bank_name FROM users WHERE id = ? FOR UPDATE",
        userId,
      );
      if (!u || u.role !== "member") return reply(SC.userNotFound);
      const balance = Number(u.balance);
      if (takesNewMoney(action, txns)) {
        const blocked = await isBlocked({ phone: u.phone, bankCode: u.bank_code, bankAccount: u.bank_account, name: u.name, bankName: u.bank_name });
        if (u.status !== "active" || blocked) return reply(SC.forbidden, { balanceBefore: toBaht(balance), balanceAfter: toBaht(balance) });
      }
      const snap = await snapshotFor(userId, productId, txns, balance);
      const out = ENGINE[action](snap, txns);
      if (out.code === SC.ok) await persist(userId, productId, snap, out, requestId, now);
      return reply(out.code, { balanceBefore: toBaht(out.balanceBefore), balanceAfter: toBaht(out.balanceAfter) });
    });
  } catch (error) {
    if (error instanceof Collision) return reply(SC.duplicate);
    if (!notMigrated(error)) console.error("[games] callback failed:", action, error instanceof Error ? error.message : error);
    return reply(SC.internal);
  }
}

/* ---------- opening a game ---------- */

/** The aggregator's languages: its games have no Khmer, so Khmer players get them in English. */
const LANGUAGE: Record<string, string> = { en: "en", km: "en" };

export type LaunchError = "off" | "notFound" | "blocked" | "failed";

const NO_BET_LIMIT: LoginBetLimit = { betLimit: [] };

/**
 * The bet limit a provider's games open with, as staff set it on the back office's games page
 * (src/lib/bet-limits.ts). Until the back office has added the columns (its migration 29) none can have
 * been set: the provider's own limits.
 */
async function betLimitOf(productId: string): Promise<LoginBetLimit> {
  try {
    const row = await q1<{ grp: string; bet_limit: unknown; bet_limit_custom: unknown }>(
      "SELECT grp, bet_limit, bet_limit_custom FROM game_products WHERE product_id = ?",
      productId,
    );
    return row ? loginBetLimit(productId, betLimitKind(productId, row.grp), readBetLimit(row.bet_limit, row.bet_limit_custom)) : NO_BET_LIMIT;
  } catch (error) {
    if (notMigrated(error)) return NO_BET_LIMIT;
    throw error;
  }
}

/**
 * A game URL for a member, or why there is none: the provider must be offered and switched on, the game in
 * its list, and the member active and not blocked. AMB makes the player on their first game. The game opens
 * with the provider's bet limit as staff set it (none set: the provider's own).
 */
export async function launchGame(
  userId: number,
  productId: string,
  gameCode: string,
  mobile: boolean,
  lang: string,
): Promise<{ ok: true; url: string } | { ok: false; error: LaunchError }> {
  if (!ambReady()) return { ok: false, error: "off" };
  const [product, game, user, betLimit] = await Promise.all([
    q1<{ enabled: number; available: number }>("SELECT enabled, available FROM game_products WHERE product_id = ?", productId),
    q1<{ code: string }>("SELECT code FROM game_catalog WHERE product_id = ? AND code = ?", productId, gameCode),
    q1<UserRow>("SELECT id, role, status, balance, phone, name, bank_code, bank_account, bank_name FROM users WHERE id = ?", userId),
    betLimitOf(productId),
  ]);
  if (!product || Number(product.enabled) !== 1 || Number(product.available) !== 1 || !game) return { ok: false, error: "notFound" };
  if (!user || user.role !== "member" || user.status !== "active") return { ok: false, error: "blocked" };
  if (await isBlocked({ phone: user.phone, bankCode: user.bank_code, bankAccount: user.bank_account, name: user.name, bankName: user.bank_name }))
    return { ok: false, error: "blocked" };
  // Where the game's exit button leads: a page that closes the site's game window (or, for a game opened in
  // its own tab, goes to the home page in the member's language): app/api/game-exit.
  const home = `${SITE.url.replace(/\/+$/, "")}/api/game-exit?lang=${lang}`;
  try {
    const url = await ambLogin({
      username: ambUsername(ambPrefix(), userId),
      productId,
      gameCode,
      isMobileLogin: mobile,
      sessionToken: randomUUID(),
      language: LANGUAGE[lang] ?? "en",
      callbackUrl: /^https?:\/\//.test(home) ? home : undefined,
      ...betLimit,
    });
    return { ok: true, url };
  } catch (error) {
    // A limit outside what the provider accepts fails every login to it: say so, for whoever reads the log.
    const limited = betLimit.limit !== undefined || betLimit.betLimit.length > 0 ? "(with the bet limit set on the games page)" : "";
    console.error("[games] launch failed:", productId, limited, error instanceof Error ? error.message : error);
    return { ok: false, error: "failed" };
  }
}
