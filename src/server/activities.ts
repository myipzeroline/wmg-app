import "server-only";
import { randomInt } from "node:crypto";
import { q1, run, tx } from "@/server/db";
import { InsufficientPointsError, movePoints, type PointKind } from "@/server/points";
import { numberRequest } from "@/server/request-refs";
import { affordableSlot, CHANCE_TOTAL, checkinDay, checkinMissing, checkinSince, liveMissions, missionProgress, pickPrize, redeemBlock, type Mission, type MissionFacts } from "@/server/rules/activities";
import { dayKey, dayStartMs } from "@/server/rules/time";
import { getSettings } from "@/server/settings";
import { giveCredit, guarded, type Guard } from "@/server/credit-guard";
import { boundFail, type Fail } from "@/server/finance";

/**
 * The point activities the back office configures on /activities: the lucky wheel (points for a
 * spin, credit prizes), the daily check-in (points), and the point shop (points for credit). The
 * server draws every result; the screen only shows it. Credit lands in the website wallet with its
 * turnover requirement, and puts the member under the credit guard's condition (server/credit-guard.ts):
 * while they are under one, the wheel and the shop pay nothing (no points are taken either).
 */

const fail = (message: string, vars?: Record<string, string | number>): Fail => ({ ok: false, message, vars });
const baht = (satang: number) => (satang / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });

class Refusal extends Error {
  constructor(readonly result: Fail) {
    super(result.message);
  }
}

async function depositedSince(userId: number, since: number): Promise<number> {
  return Number((await q1<{ s: number | null }>("SELECT SUM(amount) AS s FROM deposits WHERE user_id = ? AND status = 'approved' AND reviewed_at >= ?", userId, since))?.s ?? 0);
}

/** Credit won, with its turnover requirement, as an activity's (the member is free: the caller checked). */
async function payCredit(guard: Guard, userId: number, amount: number, turnoverX: number, ref: string, note: string) {
  if (amount <= 0) return;
  await giveCredit(guard, userId, amount, "game", { ref, note, turnover: amount * Math.max(0, turnoverX), source: "activity" });
}

/* ---------- lucky wheel ---------- */

export type SpinResult = { ok: true; slot: number; prize: number; points: number; spinsLeft: number | null } | Fail;

export async function spinWheel(userId: number, now = Date.now()): Promise<SpinResult> {
  const { wheel } = (await getSettings()).activities;
  if (!wheel.enabled) return fail("กงล้อปิดอยู่ชั่วคราว");
  const today = dayStartMs(dayKey(now));
  let remaining: number | null = null;
  if (wheel.dailyBudget > 0) {
    const paid = await q1<{ s: number | null }>("SELECT SUM(prize) AS s FROM wheel_spins WHERE created_at >= ?", today);
    remaining = wheel.dailyBudget - Number(paid?.s ?? 0);
    if (remaining <= 0) return fail("วันนี้รางวัลหมดแล้ว มาหมุนใหม่พรุ่งนี้");
  }
  const slot = affordableSlot(wheel.prizes, pickPrize(wheel.prizes, randomInt(0, CHANCE_TOTAL)), remaining);
  const prize = wheel.prizes[slot].amount;
  try {
    return await guarded(userId, async (guard) => {
      if (guard.bound) throw new Refusal(boundFail(guard));
      const row = await q1<{ points: number }>("SELECT points FROM member_points WHERE user_id = ? FOR UPDATE", userId);
      if (Number(row?.points ?? 0) < wheel.cost) throw new Refusal(fail("แต้มไม่พอ ต้องใช้ {n} แต้มต่อครั้ง", { n: wheel.cost }));
      let spinsLeft: number | null = null;
      if (wheel.dailyLimit > 0) {
        const done = Number((await q1<{ n: number }>("SELECT COUNT(*) AS n FROM wheel_spins WHERE user_id = ? AND created_at >= ?", userId, today))?.n ?? 0);
        if (done >= wheel.dailyLimit) throw new Refusal(fail("วันนี้หมุนครบ {n} ครั้งแล้ว มาหมุนใหม่พรุ่งนี้", { n: wheel.dailyLimit }));
        spinsLeft = wheel.dailyLimit - done - 1;
      }
      const id = (await run("INSERT INTO wheel_spins (user_id, cost, slot, prize, created_at) VALUES (?, ?, ?, ?, ?)", userId, wheel.cost, slot, prize, now)).lastId;
      const ref = await numberRequest("WH", id, now);
      const points = await movePoints(userId, -wheel.cost, "wheel", { ref, now });
      await payCredit(guard, userId, prize, wheel.turnoverX, ref, "วงล้อนำโชค");
      return { ok: true as const, slot, prize, points, spinsLeft };
    }, { now });
  } catch (error) {
    if (error instanceof Refusal) return error.result;
    if (error instanceof InsufficientPointsError) return fail("แต้มไม่พอ ต้องใช้ {n} แต้มต่อครั้ง", { n: wheel.cost });
    throw error;
  }
}

/* ---------- daily check-in ---------- */

export type CheckinResult = { ok: true; day: number; points: number; balance: number } | Fail;

export async function checkIn(userId: number, now = Date.now()): Promise<CheckinResult> {
  const { checkin } = (await getSettings()).activities;
  if (!checkin.enabled) return fail("เช็คอินปิดอยู่ชั่วคราว");
  const missing = checkinMissing(checkin, await depositedSince(userId, checkinSince(now, checkin.withinDays || 1)));
  if (missing > 0) return fail("ฝากเงินอีก {amount} เครดิต ภายใน {days} วัน เพื่อเช็คอินวันนี้", { amount: baht(missing), days: checkin.withinDays });
  const today = dayKey(now);
  try {
    return await tx(async () => {
      // The member's point row keeps two taps from both checking in.
      await run("INSERT INTO member_points (user_id, points, updated_at) VALUES (?, 0, ?) ON DUPLICATE KEY UPDATE user_id = user_id", userId, now);
      await q1("SELECT points FROM member_points WHERE user_id = ? FOR UPDATE", userId);
      const last = await q1<{ day_key: string; streak_day: number }>("SELECT day_key, streak_day FROM member_checkins WHERE user_id = ? ORDER BY day_key DESC LIMIT 1", userId);
      const { claimed, day } = checkinDay(last ? { dayKey: last.day_key, streakDay: Number(last.streak_day) } : null, today);
      if (claimed) throw new Refusal(fail("วันนี้เช็คอินแล้ว พรุ่งนี้มาใหม่"));
      const points = checkin.rewards[day - 1] ?? 0;
      await run("INSERT INTO member_checkins (user_id, day_key, streak_day, points, created_at) VALUES (?, ?, ?, ?, ?)", userId, today, day, points, now);
      const balance = points > 0 ? await movePoints(userId, points, "checkin", { ref: `CI${today}`, note: `เช็คอินวันที่ ${day}`, now }) : 0;
      return { ok: true as const, day, points, balance };
    });
  } catch (error) {
    if (error instanceof Refusal) return error.result;
    if ((error as { errno?: number }).errno === 1062) return fail("วันนี้เช็คอินแล้ว พรุ่งนี้มาใหม่");
    throw error;
  }
}

/* ---------- point shop ---------- */

export type RedeemResult = { ok: true; credit: number; points: number } | Fail;

export async function redeemItem(userId: number, itemId: string, now = Date.now()): Promise<RedeemResult> {
  const { shop } = (await getSettings()).activities;
  if (!shop.enabled) return fail("ร้านแลกแต้มปิดอยู่ชั่วคราว");
  const item = shop.items.find((i) => i.id === itemId && i.active);
  if (!item) return fail("ไม่พบแพ็กเกจนี้");
  const today = dayKey(now);
  try {
    return await guarded(userId, async (guard) => {
      if (guard.bound) throw new Refusal(boundFail(guard));
      await run("INSERT INTO member_points (user_id, points, updated_at) VALUES (?, 0, ?) ON DUPLICATE KEY UPDATE user_id = user_id", userId, now);
      const points = Number((await q1<{ points: number }>("SELECT points FROM member_points WHERE user_id = ? FOR UPDATE", userId))?.points ?? 0);
      const [mine, sold, paid] = await Promise.all([
        q1<{ n: number }>("SELECT COUNT(*) AS n FROM member_redemptions WHERE user_id = ? AND day_key = ?", userId, today),
        q1<{ n: number }>("SELECT COUNT(*) AS n FROM member_redemptions WHERE item_id = ? AND day_key = ?", item.id, today),
        q1<{ s: number | null }>("SELECT SUM(credit) AS s FROM member_redemptions WHERE day_key = ?", today),
      ]);
      const block = redeemBlock(shop, item, {
        points,
        mineToday: Number(mine?.n ?? 0),
        soldToday: Number(sold?.n ?? 0),
        paidToday: Number(paid?.s ?? 0),
        deposited: await depositedSince(userId, checkinSince(now, shop.withinDays || 1)),
      });
      if (block) {
        const messages: Record<typeof block.code, Fail> = {
          deposit: fail("ฝากเงินอีก {amount} เครดิต ภายใน {days} วัน เพื่อแลกแต้ม", { amount: "short" in block ? baht(block.short) : "0", days: shop.withinDays }),
          points: fail("แต้มไม่พอ ขาดอีก {n} แต้ม", { n: "short" in block ? block.short : 0 }),
          limit: fail("วันนี้แลกครบ {n} ครั้งแล้ว", { n: shop.perMemberDaily }),
          stock: fail("แพ็กเกจนี้วันนี้หมดแล้ว"),
          budget: fail("วันนี้รางวัลหมดแล้ว มาแลกใหม่พรุ่งนี้"),
        };
        throw new Refusal(messages[block.code]);
      }
      const id = (
        await run("INSERT INTO member_redemptions (user_id, item_id, day_key, points, credit, created_at) VALUES (?, ?, ?, ?, ?, ?)", userId, item.id, today, item.points, item.credit, now)
      ).lastId;
      const ref = await numberRequest("RD", id, now);
      const left = await movePoints(userId, -item.points, "redeem", { ref, now });
      await payCredit(guard, userId, item.credit, shop.turnoverX, ref, "แลกแต้ม");
      return { ok: true as const, credit: item.credit, points: left };
    }, { now });
  } catch (error) {
    if (error instanceof Refusal) return error.result;
    if (error instanceof InsufficientPointsError) return fail("แต้มไม่พอ");
    throw error;
  }
}

/* ---------- daily missions ---------- */

/** Only the fact this mission is measured by, read now (the member state's copy may be seconds old). */
async function missionFacts(userId: number, kind: Mission["kind"], today: string, todayStart: number): Promise<MissionFacts> {
  const facts: MissionFacts = { deposited: 0, bets: 0, checkedIn: false, spins: 0 };
  if (kind === "deposit") facts.deposited = await depositedSince(userId, todayStart);
  else if (kind === "play") facts.bets = Number((await q1<{ s: number | null }>("SELECT SUM(bets) AS s FROM game_daily_stats WHERE user_id = ? AND day_key = ?", userId, today))?.s ?? 0);
  else if (kind === "checkin") facts.checkedIn = !!(await q1("SELECT 1 AS x FROM member_checkins WHERE user_id = ? AND day_key = ?", userId, today));
  else facts.spins = Number((await q1<{ n: number }>("SELECT COUNT(*) AS n FROM wheel_spins WHERE user_id = ? AND created_at >= ?", userId, todayStart))?.n ?? 0);
  return facts;
}

/** How a mission reads in the points ledger: "ภารกิจรายวัน: ฝากเงินครบ 300 เครดิต". */
function missionNote(m: Mission): string {
  const goal = m.kind === "deposit" ? `ฝากเงินครบ ${baht(m.target)} เครดิต` : m.kind === "play" ? `เล่นครบ ${baht(m.target)} เครดิต` : m.kind === "checkin" ? "เช็คอินวันนี้" : `หมุนกงล้อครบ ${m.target} ครั้ง`;
  return `ภารกิจรายวัน: ${goal}`;
}

export type MissionResult = { ok: true; points: number; balance: number } | Fail;

/**
 * Pay a daily mission's points once its goal is reached today. The claim row's unique key (member, day,
 * mission) keeps a mission from paying twice, even from two taps at once.
 */
export async function claimMission(userId: number, missionId: string, now = Date.now()): Promise<MissionResult> {
  const { activities } = await getSettings();
  const mission = liveMissions(activities).find((m) => m.id === missionId);
  if (!mission) return fail("ภารกิจนี้ปิดอยู่");
  const today = dayKey(now);
  if (!missionProgress(mission, await missionFacts(userId, mission.kind, today, dayStartMs(today))).done) return fail("ยังทำภารกิจนี้ไม่ครบ");
  const note = missionNote(mission);
  const pay = (kind: PointKind) =>
    tx(async () => {
      await run("INSERT INTO member_missions (user_id, day_key, mission_id, points, created_at) VALUES (?, ?, ?, ?, ?)", userId, today, mission.id, mission.points, now);
      return movePoints(userId, mission.points, kind, { ref: `MS${today}${mission.id}`, note, now });
    });
  try {
    let balance: number;
    try {
      balance = await pay("mission");
    } catch (error) {
      const errno = (error as { errno?: number }).errno;
      // A points ledger from the first system may only know its first kinds: the points still arrive, as a
      // daily check-in reward whose note names the mission.
      if (errno !== 1265 && errno !== 1366 && errno !== 1406) throw error;
      balance = await pay("checkin");
    }
    return { ok: true, points: mission.points, balance };
  } catch (error) {
    const errno = (error as { errno?: number }).errno;
    if (errno === 1062) return fail("รับแต้มภารกิจนี้แล้ววันนี้");
    // Before the back office's migration 21 creates the table.
    if (errno === 1146) return fail("ภารกิจยังไม่พร้อม ลองใหม่ภายหลัง");
    throw error;
  }
}
