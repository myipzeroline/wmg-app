import "server-only";
import { uuidv7 } from "@/lib/uuid";
import { q1, run, tolerateMissingTable } from "@/server/db";
import type { Fail } from "@/server/finance";
import { welcomeDone, welcomeEndsAt, welcomeOpen, type WelcomeFacts, type WelcomeSettings } from "@/server/rules/activities";
import { getSettings } from "@/server/settings";
import { giveCredit, guarded } from "@/server/credit-guard";
import { boundFail } from "@/server/finance";

/*
 * The welcome missions (the back office's /activities, server/rules/activities): within their first days a new
 * member adds a bank account, gets a deposit of at least the amount set credited, and plays a first game (a bet in
 * a game, or money moved into Pussy888 / 918Kiss); then claims the reward once, in credit with its turnover.
 * member_welcome (the back office's migration 35) keeps the claim, one row per member: before it exists the
 * missions are not offered.
 */

export interface WelcomeState {
  /** satang */
  reward: number;
  turnoverX: number;
  /** satang a credited deposit must reach */
  minDeposit: number;
  /** when the member's days end (null: no limit) */
  endsAt: number | null;
  steps: WelcomeFacts;
}

const fail = (message: string, vars?: Record<string, string | number>): Fail => ({ ok: false, message, vars });

/** What the member has done of the three. */
async function welcomeFacts(userId: number, minDeposit: number): Promise<WelcomeFacts> {
  const [r, moved] = await Promise.all([
    q1<{ bank: number | null; deposit: number; game: number }>(
      `SELECT (SELECT bank_account IS NOT NULL AND bank_account <> '' FROM users WHERE id = ?) AS bank,
              EXISTS (SELECT 1 FROM deposits WHERE user_id = ? AND status = 'approved' AND amount >= ?) AS deposit,
              EXISTS (SELECT 1 FROM game_txns WHERE user_id = ? AND bet > 0) AS game`,
      userId,
      userId,
      minDeposit,
      userId,
    ),
    // Money moved into Pussy888 / 918Kiss counts as playing (no table before the back office's migration 33)
    tolerateMissingTable(() => q1<{ n: number }>("SELECT EXISTS (SELECT 1 FROM transfer_moves WHERE user_id = ? AND amount > 0 AND status = 'done') AS n", userId), undefined),
  ]);
  return { bank: Number(r?.bank) === 1, deposit: Number(r?.deposit) === 1, game: Number(r?.game) === 1 || Number(moved?.n) === 1 };
}

/** The member's welcome missions while they are open to them and not claimed; null otherwise. */
export async function welcomeState(userId: number, createdAt: number, w: WelcomeSettings, now = Date.now()): Promise<WelcomeState | null> {
  if (!welcomeOpen(w, createdAt, now)) return null;
  const claimed = await tolerateMissingTable(async () => !!(await q1("SELECT 1 AS x FROM member_welcome WHERE user_id = ?", userId)), true);
  if (claimed) return null;
  return { reward: w.reward, turnoverX: w.turnoverX, minDeposit: w.minDeposit, endsAt: welcomeEndsAt(w, createdAt), steps: await welcomeFacts(userId, w.minDeposit) };
}

export type WelcomeClaim = { ok: true; reward: number } | Fail;

/** Pay the welcome reward once, with its turnover, when all three are done within the member's days. */
export async function claimWelcome(userId: number, now = Date.now()): Promise<WelcomeClaim> {
  const w = (await getSettings()).activities.welcome;
  const u = await q1<{ created_at: number; status: string }>("SELECT created_at, status FROM users WHERE id = ? AND role = 'member'", userId);
  if (!u || u.status !== "active") return fail("บัญชีนี้รับรางวัลไม่ได้ในตอนนี้ กรุณาติดต่อแอดมิน");
  if (!welcomeOpen(w, Number(u.created_at), now)) return fail("ภารกิจต้อนรับหมดเวลาแล้ว");
  if (!welcomeDone(await welcomeFacts(userId, w.minDeposit))) return fail("ทำภารกิจให้ครบ 3 อย่างก่อน แล้วกดรับรางวัล");
  try {
    // Under the credit guard's condition the reward waits: the member claims it once free.
    const refused = await guarded(
      userId,
      async (guard) => {
        if (guard.bound) return boundFail(guard);
        // The row first: a second claim fails on its key before any money moves
        await run("INSERT INTO member_welcome (user_id, reward, claimed_at) VALUES (?, ?, ?)", userId, w.reward, now);
        await giveCredit(guard, userId, w.reward, "bonus", { ref: uuidv7(now), note: "ภารกิจต้อนรับสมาชิกใหม่", turnover: w.reward * Math.max(0, w.turnoverX), source: "activity" });
        return null;
      },
      { now },
    );
    if (refused) return refused;
  } catch (error) {
    const errno = (error as { errno?: number }).errno;
    if (errno === 1062) return fail("คุณรับรางวัลภารกิจต้อนรับไปแล้ว");
    if (errno === 1146) return fail("ยังรับรางวัลไม่ได้ในตอนนี้ กรุณาลองใหม่ภายหลัง");
    throw error;
  }
  return { ok: true, reward: w.reward };
}
