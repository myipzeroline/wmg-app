import "server-only";
import { centsOfUnits, isWholeCents, unitsOfCents, withdrawableUnits, withdrawLeast, withdrawUnderCap } from "@/lib/credits";
import { birthdayProblem, bkkDay, clockText, isBirthdayScope, streakProblem, timeWindow, windowOpen, type BirthdayProblem } from "@/lib/promo-rules";
import { randomInt } from "node:crypto";
import { json, q, q1, run, tolerateMissingColumn, tolerateMissingTable, touchMember, tx, withLock } from "@/server/db";
import { normalizeAccount } from "@/server/rules/blocklist";
import { BLOCKED_MESSAGE, isBlocked, memberBlocked } from "@/server/blocklist";
import { BANKS, memberBanks } from "@/server/rules/banks";
import { dayKey, dayStartMs } from "@/server/rules/time";
import { getSettings } from "@/server/settings";
import { memberGroupOf, receivingAccounts, takenToday, type ReceivingAccount } from "@/server/deposit-accounts";
import { capApplies, groupsMatter, isFull, readDepositRules, skipReason, type DepositRules } from "@/server/rules/deposit-accounts";
import { InsufficientFundsError, move } from "@/server/wallet";
import { gameCredit, giveCredit, guarded, guardSettings, type Guard } from "@/server/credit-guard";
import { bonusBlocked, capCut, depositBlocked, guardState, sourceOn, withdrawCap, type GuardSettings, type GuardSource } from "@/server/rules/credit-guard";
import { promoAmountProblem } from "@/lib/promo-offer";
import { levelOf, withdrawnSince } from "@/server/levels";
import { numberRequest } from "@/server/request-refs";
import { balancesOf, inFlight, moveLock, openMoves, syncMemberDays } from "@/server/transfer-games";
import { getUser, PRODUCT_NAME, transferReady } from "@/server/transfer-api";
import { withdrawHold, type GameHold } from "@/lib/transfer-games";
import { isComeback } from "@/lib/comeback";

/**
 * Money in and out for members. Errors come back as a Thai message (the member site's source
 * language, translated on the screen) with its values.
 *
 * Bank-transfer deposits are approved by staff in the back office; deposits through a payment gateway are in
 * gateway-deposits.ts and credited by the back office's scheduler. Either way the money lands in the main
 * balance, which the games play with directly (AMB SuperAPI's seamless wallet). A withdrawal takes it from
 * the main balance and records the request; staff pay it from the back office.
 */

export type Fail = { ok: false; message: string; vars?: Record<string, string | number> };
export const fail = (message: string, vars?: Record<string, string | number>): Fail => ({ ok: false, message, vars });

const baht = (satang: number) => (satang / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
/** Stored units as the dollars they make: "12.50". */
const usd = (units: number) => (centsOfUnits(units) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* ---------- bank account ---------- */

/** The account withdrawals are paid to. Set once by the member; changing it goes through staff. */
export async function setBankAccount(userId: number, input: { bankCode: string; account: string; name: string }): Promise<{ ok: true } | Fail> {
  const bankCode = String(input.bankCode ?? "");
  const account = normalizeAccount(String(input.account ?? ""));
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
  if (!BANKS.some((b) => b.code === bankCode)) return fail("เลือกธนาคาร");
  // Staff choose which banks members may link (back office: bank list).
  if (!memberBanks((await getSettings()).banks).includes(bankCode)) return fail("ยังไม่รองรับธนาคารนี้ กรุณาเลือกธนาคารอื่น");
  if (account.length < 8 || account.length > 16) return fail("เลขบัญชีต้องเป็นตัวเลข 8 ถึง 16 หลัก");
  if (name.length < 4 || !name.includes(" ")) return fail("กรอกชื่อและนามสกุลตามบัญชีธนาคาร");
  const me = await q1<{ phone: string | null; bank_account: string | null }>("SELECT phone, bank_account FROM users WHERE id = ?", userId);
  if (!me) return fail("ไม่พบบัญชีนี้");
  if (me.bank_account) return fail("คุณเพิ่มบัญชีธนาคารไว้แล้ว ถ้าต้องการเปลี่ยน กรุณาติดต่อแอดมิน");
  if (await isBlocked({ phone: me.phone, bankCode, bankAccount: account, name, bankName: name })) return fail("ใช้บัญชีธนาคารนี้ไม่ได้ กรุณาติดต่อแอดมิน");
  // One bank account, one member: the same bank and number on someone else's account is refused (saved with
  // dashes or spaces too).
  const taken = await q1(
    "SELECT 1 FROM users WHERE bank_code = ? AND REPLACE(REPLACE(bank_account, '-', ''), ' ', '') = ? AND id <> ? LIMIT 1",
    bankCode,
    account,
    userId,
  );
  if (taken) return fail("บัญชีธนาคารนี้ผูกกับสมาชิกอื่นแล้ว ตรวจสอบเลขบัญชีอีกครั้ง หรือติดต่อแอดมิน");
  try {
    const changed = await run(
      "UPDATE users SET bank_code = ?, bank_account = ?, bank_name = ?, name = IF(name = '', ?, name) WHERE id = ? AND bank_account IS NULL",
      bankCode,
      account,
      name,
      name,
      userId,
    );
    if (!changed.changes) return fail("คุณเพิ่มบัญชีธนาคารไว้แล้ว ถ้าต้องการเปลี่ยน กรุณาติดต่อแอดมิน");
    await touchMember(userId);
    return { ok: true };
  } catch (error) {
    if ((error as { errno?: number }).errno === 1062) return fail("บัญชีธนาคารนี้ผูกกับสมาชิกอื่นแล้ว ตรวจสอบเลขบัญชีอีกครั้ง หรือติดต่อแอดมิน");
    throw error;
  }
}

/* ---------- deposits ---------- */

interface PromotionRow {
  id: number;
  title: string;
  bonus_percent: number;
  max_bonus: number;
  min_deposit: number;
  once_per_user: number;
  /** the back office's migration 23: only for members who haven't deposited in this many days */
  away_days?: number;
  /** its migration 35: a time of day (minutes, Bangkok), the member's birthday, or a deposit streak (lib/promo-rules) */
  window_from?: number | null;
  window_to?: number | null;
  birthday?: string | null;
  streak_days?: number;
  /** its migration 44: only with a member's first deposit; a fixed withdrawal most (stored units, 0: none) */
  first_deposit_only?: number;
  withdraw_cap_max?: number;
  /** its migration 45: the most a deposit may be to take it (stored units, 0: none; the same as the minimum: that amount only) */
  max_deposit?: number;
  active: number;
}

const DAY = 86_400_000;

/** When the member last made a deposit that took this promotion (null: never). */
async function lastClaimAt(userId: number, promotionId: number): Promise<number | null> {
  const r = await q1<{ at: number | null }>(
    "SELECT MAX(d.created_at) AS at FROM promotion_claims c JOIN deposits d ON d.id = c.deposit_id WHERE c.user_id = ? AND c.promotion_id = ?",
    userId,
    promotionId,
  );
  return r?.at === null || r?.at === undefined ? null : Number(r.at);
}

const BIRTHDAY_FAIL: Record<BirthdayProblem, string> = {
  noBirthday: "โปรวันเกิด: กรอกวันเกิดในหน้าบัญชีก่อน",
  notNow: "โปรนี้รับได้เฉพาะช่วงวันเกิดของคุณ",
  tooLate: "โปรวันเกิดต้องกรอกวันเกิดไว้ล่วงหน้าอย่างน้อย 30 วัน",
  claimed: "คุณรับโปรวันเกิดของปีนี้ไปแล้ว",
};

/* ---------- the credit guard's line and turnover (server/rules/credit-guard) ---------- */

/** What each kind of bonus says when the member's credit is at or above the line. */
const LINE_FAIL = {
  promo: "รับโปรได้เมื่อเครดิตเหลือน้อยกว่า {line} เครดิต (ตอนนี้ {credit} เครดิต) ฝากแบบไม่รับโปรได้ตามปกติ",
  coupon: "ใช้คูปองได้เมื่อเครดิตเหลือน้อยกว่า {line} เครดิต (ตอนนี้ {credit} เครดิต)",
  cashback: "รับยอดเงินคืนได้เมื่อเครดิตเหลือน้อยกว่า {line} เครดิต (ตอนนี้ {credit} เครดิต)",
  affiliate: "รับค่าแนะนำได้เมื่อเครดิตเหลือน้อยกว่า {line} เครดิต (ตอนนี้ {credit} เครดิต)",
} as const;
export type BonusKind = keyof typeof LINE_FAIL;
const SOURCE_OF: Record<BonusKind, GuardSource> = { promo: "promotion", coupon: "promotion", cashback: "cashback", affiliate: "affiliate" };

/** The member's credit is at or above the line (null: a game's could not be read). */
function lineFail(kind: BonusKind, line: number, credit: number | null): Fail {
  if (credit === null) return fail("ตรวจเครดิตในเกม Pussy888 / 918Kiss ไม่ได้ในตอนนี้ ลองใหม่อีกครั้ง");
  return fail(LINE_FAIL[kind], { line: baht(line), credit: baht(credit) });
}

/**
 * Why this kind of bonus can't go to the member now: the guard and the kind are on and their credit is at or above
 * the line (the main balance, with Pussy888's and 918Kiss's credit when the main balance alone is under it), or null.
 * A first look, for what the member is about to ask for; the credit is judged again, locked, where it is given.
 */
export async function bonusLineFail(userId: number, kind: BonusKind): Promise<Fail | null> {
  const g = await guardSettings();
  if (!sourceOn(g, SOURCE_OF[kind])) return null;
  const main = Number((await q1<{ balance: number }>("SELECT balance FROM users WHERE id = ?", userId))?.balance ?? 0);
  let credit: number | null = main;
  if (main < g.threshold && (await hasTransferAccount(userId))) {
    const games = await gameCredit(userId);
    credit = games === null ? null : main + games;
  }
  return bonusBlocked(g, SOURCE_OF[kind], credit) ? lineFail(kind, g.threshold, credit) : null;
}

/**
 * Why the member may not start a deposit now, or null: under the credit guard's condition with a bonus's turnover
 * still owed (the user's rule). Credit under the line frees them (busted), as the next credit decides for good; money
 * that arrives anyway waits as held credit.
 */
export async function depositHoldFail(userId: number): Promise<Fail | null> {
  const g = await guardSettings();
  if (!g.enabled) return null;
  const row = await tolerateMissingColumn(
    () => q1<{ balance: number; turnover_required: number; condition_source: string | null }>("SELECT balance, turnover_required, condition_source FROM users WHERE id = ?", userId),
    undefined,
  );
  if (!row) return null;
  const turnover = Number(row.turnover_required);
  const credit = Number(row.balance) + (await inFlight(userId));
  if (!depositBlocked(g, { source: row.condition_source, credit, turnover })) return null;
  return fail("ยังมียอดเทิร์นจากโบนัสเหลืออีก {amount} เครดิต ฝากเพิ่มได้เมื่อเล่นครบ หรือเมื่อเครดิตเหลือน้อยกว่า {line} เครดิต", {
    amount: baht(turnover),
    line: baht(g.threshold),
  });
}

export async function promotionProblem(userId: number, promotionId: number, amount: number): Promise<Fail | null> {
  const p = await q1<PromotionRow>("SELECT * FROM promotions WHERE id = ?", promotionId);
  if (!p || !p.active) return fail("โปรโมชั่นนี้ปิดแล้ว");
  if (p.bonus_percent <= 0) return fail("โปรโมชั่นนี้ไม่ได้ให้โบนัสเงินฝาก");
  // The deposits it takes (lib/promo-offer promoAmountProblem, as the back office judges them): from its minimum to its
  // most deposit (that amount only when the two are the same), and never over a fixed withdrawal most, which would cut
  // the member's own money at withdrawal (only while the guard keeps caps for promotions). A bank transfer's tail comes
  // after: what the member asks for is what is checked (the back office allows the tail as it credits).
  const min = Number(p.min_deposit);
  const maxDeposit = Number(p.max_deposit ?? 0);
  const most = sourceOn(await guardSettings(), "promotion") ? Number(p.withdraw_cap_max ?? 0) : 0;
  const fit = promoAmountProblem(amount, { minDeposit: min, maxDeposit, withdrawCapMax: most });
  if (fit === "exact") return fail("โปรนี้ต้องฝาก ${amount} พอดีเท่านั้น", { amount: usd(min) });
  if (fit === "min") return fail("โปรนี้ต้องฝากขั้นต่ำ ${amount}", { amount: usd(min) });
  if (fit === "max") return fail("โปรนี้ฝากได้ไม่เกิน ${amount}", { amount: usd(maxDeposit) });
  if (fit === "most") return fail("โปรนี้ฝากได้ไม่เกิน ${amount}", { amount: usd(most) });
  if (p.once_per_user && (await q1("SELECT 1 FROM promotion_claims WHERE user_id = ? AND promotion_id = ?", userId, promotionId))) return fail("คุณรับโปรโมชั่นนี้ไปแล้ว");
  // Only with the member's first deposit: none of theirs credited yet (the back office checks again as it credits).
  if (Number(p.first_deposit_only ?? 0) === 1 && (await q1("SELECT 1 AS x FROM deposits WHERE user_id = ? AND status = 'approved' LIMIT 1", userId))) {
    return fail("โปรนี้สำหรับยอดฝากแรกเท่านั้น");
  }
  const away = Number(p.away_days ?? 0);
  if (away > 0) {
    const last = await q1<{ at: number | null }>("SELECT MAX(COALESCE(reviewed_at, created_at)) AS at FROM deposits WHERE user_id = ? AND status = 'approved'", userId);
    if (!isComeback(last?.at === null || last?.at === undefined ? null : Number(last.at), Date.now(), away)) return fail("โปรนี้สำหรับสมาชิกที่ไม่ได้ฝากมา {days} วันขึ้นไป", { days: away });
  }
  // Happy hour, birthday and streak promotions (the back office's migration 35), as of now
  const at = Date.now();
  const hours = timeWindow(p.window_from, p.window_to);
  if (hours && !windowOpen(hours, at)) return fail("โปรนี้รับได้เฉพาะเวลา {from}–{to} น.", { from: clockText(hours.from), to: clockText(hours.to) });
  const streak = Number(p.streak_days ?? 0);
  if (isBirthdayScope(p.birthday) || streak > 0) {
    const claimed = await lastClaimAt(userId, promotionId);
    if (isBirthdayScope(p.birthday)) {
      const m = await q1<{ birth_date: string | null; birth_date_set_at: number | null }>("SELECT birth_date, birth_date_set_at FROM users WHERE id = ?", userId);
      const problem = birthdayProblem(
        { birthDate: m?.birth_date ?? null, birthDateSetAt: m?.birth_date_set_at === null || m?.birth_date_set_at === undefined ? null : Number(m.birth_date_set_at) },
        p.birthday,
        claimed,
        at,
      );
      if (problem) return fail(BIRTHDAY_FAIL[problem]);
    }
    if (streak > 0) {
      const rows = await q<{ created_at: number }>("SELECT created_at FROM deposits WHERE user_id = ? AND status = 'approved' AND created_at >= ?", userId, at - streak * DAY);
      const problem = streakProblem(streak, new Set(rows.map((r) => bkkDay(Number(r.created_at)))), claimed, at);
      if (problem === "short") return fail("โปรนี้รับได้เมื่อฝากติดต่อกันครบ {days} วัน (รวมวันนี้)", { days: streak });
      if (problem === "claimed") return fail("คุณรับโปรฝากติดต่อกันรอบนี้ไปแล้ว");
    }
  }
  // Last, as it may ask the games: no bonus at or above the credit guard's line.
  return bonusLineFail(userId, "promo");
}

/**
 * Start a deposit: the member transfers the amount (plus a few satang that make it unique on the receiving
 * account, so its bank notification can be matched to this deposit alone) before it expires. The tail is whole
 * cents, so a bank transfer carries it; what the member asked for is kept beside it (requested_amount): a promotion
 * is judged on that (payments/rules askedAmount).
 *
 * From the back office's migration 19 the amount is held (match_slot = 1) and MariaDB refuses a second held
 * deposit asking for the same amount on the same account; the back office lets it go a while after the
 * deposit closes, so a late notification still finds this deposit and nobody else's.
 *
 * The account is the one staff's rules give this member now (server/rules/deposit-accounts.ts): in staff's
 * order, the first in use, shown at this hour, open to the member's group, and with room today for the amount.
 */
export async function createDeposit(userId: number, baseAmount: number, promotionId: number | null, now = Date.now()): Promise<{ ok: true; id: number } | Fail> {
  const { wallet: w, activities, depositRules } = await getSettings();
  if (!isWholeCents(baseAmount) || baseAmount <= 0) return fail("กรอกจำนวนเงินเป็นดอลลาร์ ทศนิยมไม่เกิน 2 ตำแหน่ง");
  if (baseAmount < w.depositMin) return fail("ฝากขั้นต่ำ ${amount}", { amount: usd(w.depositMin) });
  if (baseAmount > w.depositMax) return fail("ฝากได้สูงสุด ${amount} ต่อครั้ง", { amount: usd(w.depositMax) });
  // The money may only come from the member's own linked account (the LINE matching and staff check the sender against it).
  const payer = await q1<{ status: string; phone: string | null; name: string | null; bank_code: string | null; bank_account: string | null; bank_name: string | null }>(
    "SELECT status, phone, name, bank_code, bank_account, bank_name FROM users WHERE id = ?",
    userId,
  );
  if (!payer || payer.status !== "active") return fail("บัญชีของคุณใช้งานไม่ได้ในตอนนี้ กรุณาติดต่อแอดมิน");
  if (!payer.bank_code || !payer.bank_account || !payer.bank_name) return fail("เพิ่มบัญชีธนาคารของคุณก่อน ฝากได้จากบัญชีนั้นเท่านั้น");
  if (await isBlocked({ phone: payer.phone, bankCode: payer.bank_code, bankAccount: payer.bank_account, name: payer.name, bankName: payer.bank_name })) return fail(BLOCKED_MESSAGE);
  const hold = await depositHoldFail(userId);
  if (hold) return hold;
  if (promotionId !== null) {
    const problem = await promotionProblem(userId, promotionId, baseAmount);
    if (problem) return problem;
  }
  const rules = readDepositRules(depositRules);
  const accounts = await receivingAccounts();
  // The member's group matters only when some account is kept from some group.
  const group = groupsMatter(accounts) ? await memberGroupOf(userId, rules, activities.levels, now) : null;
  const open = accounts.filter((a) => skipReason(a, group, now, rules, 0) === null);
  if (open.length === 0) return fail("ตอนนี้ฝากแบบโอนผ่านบัญชีธนาคารไม่ได้ชั่วคราว กรุณาติดต่อแอดมิน");
  const held = await tolerateMissingColumn(async () => (await q("SELECT match_slot FROM deposits LIMIT 0"), true), false);
  // 1 to 9 cents first, then up to 99 cents (payments/rules BANK_TAIL_MAX) when those are all taken: whole cents, so
  // the bank transfer can carry them, and credited with the rest.
  const tail = (wide: boolean) => unitsOfCents(randomInt(1, wide ? 100 : 10));
  const record = async () => {
    await run("UPDATE deposits SET status = 'expired', note = 'สร้างรายการใหม่แทน' WHERE user_id = ? AND status = 'awaiting'", userId);
    const bank = await withRoom(open, rules, baseAmount, now);
    // Rolled back: the member's open deposit stays open.
    if (!bank) throw new Refusal(fail("ยอดนี้ฝากผ่านบัญชีธนาคารไม่ได้ในตอนนี้ ลองลดยอดลง หรือติดต่อแอดมิน"));
    for (let tries = 0; tries < 60; tries++) {
      const amount = baseAmount + tail(tries >= 20);
      const taken = await q1(
        held
          ? "SELECT 1 FROM deposits WHERE bank_account_id = ? AND amount = ? AND (match_slot = 1 OR status IN ('awaiting','pending'))"
          : "SELECT 1 FROM deposits WHERE bank_account_id = ? AND amount = ? AND status IN ('awaiting','pending')",
        bank.id,
        amount,
      );
      if (taken) continue;
      let id: number;
      try {
        id = (
          await run(
            `INSERT INTO deposits (user_id, amount, promotion_id, status, to_bank, bank_account_id, created_at, expires_at${held ? ", match_slot" : ""})
             VALUES (?, ?, ?, 'awaiting', ?, ?, ?, ?${held ? ", 1" : ""})`,
            userId,
            amount,
            promotionId,
            json.str({ bank: bank.bankCode, account: bank.accountNo, name: bank.accountName }),
            bank.id,
            now,
            now + w.depositWindowMin * 60_000,
          )
        ).lastId;
      } catch (error) {
        // Another deposit took this amount on this account a moment ago: try another one.
        if ((error as { errno?: number }).errno === 1062) continue;
        throw error;
      }
      await numberRequest("DP", id, now);
      // What the member asked for, before its tail (the back office's migration 41): a promotion is judged on it.
      await tolerateMissingColumn(() => run("UPDATE deposits SET requested_amount = ? WHERE id = ?", baseAmount, id), undefined);
      return { ok: true as const, id };
    }
    return fail("ตอนนี้ฝากยอดนี้ไม่ได้ ลองเปลี่ยนยอด หรือรอสักครู่แล้วลองใหม่");
  };
  try {
    return await tx(record);
  } catch (error) {
    if (error instanceof Refusal) return error.result;
    throw error;
  }
}

/**
 * The first of `open` (in staff's order) with room today for `amount`, the whole baht asked for; the few
 * satang that make the amount unique are not counted. An account with a cap is locked while its day is
 * counted, so two members depositing at once cannot both take its last room. Call inside the deposit's
 * transaction, after the member's own open deposit has been closed: it no longer counts.
 */
async function withRoom(open: ReceivingAccount[], rules: DepositRules, amount: number, now: number): Promise<ReceivingAccount | null> {
  for (const a of open) {
    if (!capApplies(a, rules)) return a;
    await q1("SELECT id FROM bank_accounts WHERE id = ? FOR UPDATE", a.id);
    const used = (await takenToday([a.id], now)).get(a.id) ?? 0;
    if (!isFull(a, rules, used, amount)) return a;
  }
  return null;
}

/** Attach (or replace) the transfer slip of a deposit that is not reviewed yet. */
export async function attachSlip(userId: number, depositId: number, slipName: string): Promise<{ ok: true } | Fail> {
  const changed = await run("UPDATE deposits SET slip = ? WHERE id = ? AND user_id = ? AND status IN ('awaiting','pending')", slipName, depositId, userId);
  return changed.changes ? { ok: true } : fail("รายการนี้ดำเนินการไปแล้ว");
}

/** The member says the transfer is done: the deposit waits for staff. */
export async function confirmDeposit(userId: number, depositId: number, now = Date.now()): Promise<{ ok: true } | Fail> {
  const { wallet } = await getSettings();
  return tx(async () => {
    const d = await q1<{ status: string; expires_at: number; slip: string | null }>("SELECT status, expires_at, slip FROM deposits WHERE id = ? AND user_id = ? FOR UPDATE", depositId, userId);
    if (!d) return fail("ไม่พบรายการฝาก");
    if (d.status !== "awaiting") return fail("รายการนี้ดำเนินการไปแล้ว");
    if (now > Number(d.expires_at)) {
      await run("UPDATE deposits SET status = 'expired' WHERE id = ?", depositId);
      return fail("รายการหมดเวลา กรุณาสร้างรายการฝากใหม่");
    }
    if (wallet.slipRequired && !d.slip) return fail("แนบสลิปการโอนก่อนกดยืนยัน");
    await run("UPDATE deposits SET status = 'pending', confirmed_at = ? WHERE id = ?", now, depositId);
    return { ok: true as const };
  });
}

export async function cancelDeposit(userId: number, depositId: number): Promise<boolean> {
  return (await run("UPDATE deposits SET status = 'expired', note = 'ยกเลิกโดยสมาชิก' WHERE id = ? AND user_id = ? AND status = 'awaiting'", depositId, userId)).changes > 0;
}

/* ---------- withdrawals ---------- */

/**
 * A withdrawal of everything, made: its request, what it took, the limit that held part of it back (none: all of it),
 * and the credit cut above the member's withdrawal cap with it (0: none).
 */
export type WithdrawalMade = { ok: true; id: number; amount: number; capped: "max" | "day" | null; cut: number };

/**
 * The withdrawal cap of the condition the member is under (server/rules/credit-guard), with the room it leaves: the cap
 * less what was withdrawn since the condition began (requests not turned down), plus the member's own money refunded
 * meanwhile from a withdrawal made before it began (turned down since: it came back into the balance, never under the
 * cap). Null while there is none: no cap kept (or the back office's migration 42 not yet run), or the condition is over
 * (its source switched off, the credit under the line). Read inside the withdrawal's transaction, the member's row locked.
 */
export async function withdrawalCap(
  userId: number,
  g: GuardSettings,
  balance: number,
): Promise<{ cap: number; withdrawn: number; refunded: number; room: number } | null> {
  const row = await tolerateMissingColumn(
    () => q1<{ condition_source: string | null; condition_since: number | null; condition_cap: number | null }>("SELECT condition_source, condition_since, condition_cap FROM users WHERE id = ?", userId),
    undefined,
  );
  if (!row || row.condition_cap === null || row.condition_since === null) return null;
  if (!guardState(g, { source: row.condition_source, credit: balance, turnover: 0, capped: true }).bound) return null;
  const cap = Number(row.condition_cap);
  const since = Number(row.condition_since);
  const sums = await q1<{ withdrawn: number | null; refunded: number | null }>(
    `SELECT SUM(CASE WHEN created_at >= ? AND status <> 'rejected' THEN amount ELSE 0 END) AS withdrawn,
            SUM(CASE WHEN created_at < ? AND status = 'rejected' AND reviewed_at >= ? THEN amount ELSE 0 END) AS refunded
     FROM withdrawals WHERE user_id = ?`,
    since,
    since,
    since,
    userId,
  );
  const withdrawn = Number(sums?.withdrawn ?? 0);
  const refunded = Number(sums?.refunded ?? 0);
  return { cap, withdrawn, refunded, room: capCut(balance, cap, withdrawn, refunded).room };
}

/** A move in or out of a game not finished: its credit is on its way somewhere. */
const moving = () => fail("มีรายการโยกเครดิตกับเกมที่ยังไม่เสร็จ รอให้เสร็จก่อนแล้วค่อยถอน");

/**
 * Why Pussy888 or 918Kiss keep a withdrawal of everything back, or null (lib/transfer-games withdrawHold): a move in or
 * out not finished, credit in them (it cannot be withdrawn from there; the member moves it back first), or a game that
 * does not answer. A game this site has no API for is left out: its credit can be neither read nor moved from here. An
 * account the game no longer has holds nothing; balancesOf cannot tell that from no answer, so the game is asked again.
 */
async function gamesHolding(userId: number): Promise<Fail | null> {
  if (!(await hasTransferAccount(userId))) return null;
  const [games, moves] = await Promise.all([balancesOf(userId), openMoves(userId)]);
  const states = await Promise.all(
    games
      .filter((g) => transferReady(g.product))
      .map(async (g): Promise<GameHold> => {
        if (g.ok) return { product: g.product, state: "credit", credit: g.balance };
        try {
          const user = await getUser(g.product, g.username);
          return user ? { product: g.product, state: "credit", credit: user.balance } : { product: g.product, state: "gone" };
        } catch {
          return { product: g.product, state: "silent" };
        }
      }),
  );
  const hold = withdrawHold(states, moves.length);
  if (!hold) return null;
  if (hold.why === "moving") return moving();
  if (hold.why === "silent") return fail("ตรวจเครดิตใน {game} ไม่ได้ในตอนนี้ ลองใหม่อีกสักครู่", { game: PRODUCT_NAME[hold.product] });
  return fail("มีเครดิตค้างอยู่ใน {games} รวม {credits} เครดิต โยกกลับกระเป๋าหลักก่อนถอน", {
    games: hold.products.map((p) => PRODUCT_NAME[p]).join(" / "),
    credits: baht(hold.credit),
  });
}

/**
 * A member withdraws everything in their main wallet, in whole $0.10 steps (less than a step stays; lib/credits
 * WITHDRAW_STEP), at most the maximum per withdrawal and what is left of their VIP level's day; the rest of a bigger balance waits for the next
 * withdrawal. Nothing is withdrawn while credit sits in Pussy888 or 918Kiss: the games are read under the transfer
 * lock, so no move into a game slips in before the money is taken, and the amount under the member's row lock.
 */
export async function requestWithdrawal(userId: number, ip: string | null, now = Date.now()): Promise<WithdrawalMade | Fail> {
  const { wallet: w, activities } = await getSettings();
  type User = { status: string; balance: number; turnover_required: number; bank_code: string | null; bank_account: string | null; bank_name: string | null; phone: string | null; name: string };
  const read = () =>
    q1<User>("SELECT status, balance, turnover_required, bank_code, bank_account, bank_name, phone, name FROM users WHERE id = ? AND role = 'member'", userId);
  const user = await read();
  if (!user || user.status !== "active") return fail("บัญชีของคุณใช้งานไม่ได้ในตอนนี้ กรุณาติดต่อแอดมิน");
  if (!user.bank_code || !user.bank_account || !user.bank_name) return fail("กรุณาเพิ่มบัญชีธนาคารก่อนถอนเงิน");
  if (await isBlocked({ phone: user.phone, bankCode: user.bank_code, bankAccount: user.bank_account, name: user.name, bankName: user.bank_name })) {
    return fail("บัญชีนี้ถูกระงับการถอนเงิน กรุณาติดต่อเจ้าหน้าที่");
  }
  // Stakes on the site's games count down the requirement the moment a game takes them (src/server/games.ts).
  // Pussy888's and 918Kiss's come from their reports: read this member's now, so today's play counts.
  let turnover = Number(user.turnover_required);
  if (turnover > 0 && (await hasTransferAccount(userId))) {
    await syncMemberDays(userId).catch((error) => console.error("[finance] transfer bets:", error instanceof Error ? error.message : error));
    turnover = Number((await read())?.turnover_required ?? turnover);
  }
  if (turnover > 0) return fail("ต้องทำยอดเล่นอีก {amount} เครดิต จากโบนัสโปรโมชั่นก่อนถอน", { amount: baht(turnover) });

  // The member's VIP level may cap what goes out per day (0 = no cap beyond the wallet settings).
  const level = await levelOf(userId, activities.levels);
  const cap = level && level.tier.withdrawDaily > 0 ? level : null;
  const today = async () =>
    Number((await q1<{ n: number }>("SELECT COUNT(*) AS n FROM withdrawals WHERE user_id = ? AND created_at >= ? AND status <> 'rejected'", userId, dayStartMs(dayKey(now))))?.n ?? 0);
  const perDay = () => fail("ถอนได้วันละ {n} ครั้ง", { n: w.withdrawPerDay });
  if ((await today()) >= w.withdrawPerDay) return perDay();

  /** Inside the transaction that takes the money: everything in the wallet now, and the checks a race could change. */
  const record = async (): Promise<WithdrawalMade> => {
    const u = (await q1<User>("SELECT status, balance, turnover_required, bank_code, bank_account, bank_name, phone, name FROM users WHERE id = ? FOR UPDATE", userId))!;
    if (u.status !== "active" || !u.bank_code || !u.bank_account || !u.bank_name) throw new Refusal(fail("บัญชีของคุณใช้งานไม่ได้ในตอนนี้ กรุณาติดต่อแอดมิน"));
    // Everything in the wallet is taken: a bonus with turnover that landed since the check above (while the games were
    // read) must not go out with it. A bonus and its turnover are written together under this lock.
    if (Number(u.turnover_required) > 0) {
      throw new Refusal(fail("ต้องทำยอดเล่นอีก {amount} เครดิต จากโบนัสโปรโมชั่นก่อนถอน", { amount: baht(Number(u.turnover_required)) }));
    }
    // A move in or out of a game begun since the games were read (were the transfer lock ever lost) holds it back too.
    if ((await openMoves(userId)).length > 0) throw new Refusal(moving());
    if ((await today()) >= w.withdrawPerDay) throw new Refusal(perDay());
    // Under the member's row lock: two requests at once cannot both fit in the level's daily limit.
    const left = cap ? cap.tier.withdrawDaily - (await withdrawnSince(userId, dayStartMs(dayKey(now)))) : null;
    // A withdrawal cap (อั้นถอน): what is above the room it leaves is cut with this withdrawal, in this transaction, so
    // a withdrawal refused below cuts nothing. The usual limits then apply to what is left.
    const balance = Number(u.balance);
    const capped = await withdrawalCap(userId, await guardSettings(), balance);
    const take = withdrawUnderCap(balance, capped ? capped.room : null, { min: w.withdrawMin, max: w.withdrawMax, left });
    if (!take.ok) {
      throw new Refusal(
        take.short === "day"
          ? fail("ระดับ {level} ถอนได้วันละไม่เกิน {limit} เครดิต วันนี้ถอนได้อีก {left} เครดิต", { level: cap!.tier.name, limit: baht(cap!.tier.withdrawDaily), left: baht(withdrawableUnits(Math.max(0, left ?? 0))) })
          : take.short === "cap"
            ? fail("อั้นถอนเหลือให้ถอนอีก {room} เครดิต น้อยกว่าขั้นต่ำการถอน {min} เครดิต", { room: baht(capped?.room ?? 0), min: baht(withdrawLeast(w.withdrawMin)) })
            : fail("ยอดไม่พอถอน ต้องมีอย่างน้อย {credits} เครดิต (${amount}) จึงจะถอนได้", { credits: baht(withdrawLeast(w.withdrawMin)), amount: usd(withdrawLeast(w.withdrawMin)) }),
      );
    }
    const cut = take.cut;
    const id = (
      await run("INSERT INTO withdrawals (user_id, amount, bank_code, bank_account, bank_name, created_at) VALUES (?, ?, ?, ?, ?, ?)", userId, take.units, u.bank_code, u.bank_account, u.bank_name, now)
    ).lastId;
    const ref = await numberRequest("WD", id, now);
    if (cut > 0) {
      // Kept by the site, under the withdrawal's reference; the withdrawal row says how much went (staff and the
      // member's history show it).
      await move(userId, "balance", -cut, "cap_cut", { ref, note: "ตัดยอดเกินอั้นถอน", now });
      await run("UPDATE withdrawals SET cap_cut = ? WHERE id = ?", cut, id);
    }
    await move(userId, "balance", -take.units, "withdraw", { ref, note: "ถอนเงิน", now });
    return { ok: true, id, amount: take.units, capped: take.capped, cut };
  };

  // The games first: credit there is the member's too, so an empty main wallet is then no reason to say "not enough".
  const outcome = await withLock(
    moveLock(userId),
    async (): Promise<WithdrawalMade | Fail> => {
      const held = await gamesHolding(userId);
      if (held) return held;
      try {
        return await tx(record);
      } catch (error) {
        if (error instanceof Refusal) return error.result;
        if (error instanceof InsufficientFundsError) return fail("ยอดเงินไม่พอ");
        throw error;
      }
    },
    10,
  );
  return outcome.ran ? outcome.value : fail("มีรายการโยกเครดิตกำลังทำอยู่ ลองใหม่อีกสักครู่");
}

class Refusal extends Error {
  constructor(readonly result: Fail) {
    super(result.message);
  }
}

/* ---------- rewards into the main wallet ---------- */

/**
 * Why a member under the credit guard's condition gets no new credit now (server/credit-guard.ts): the line their
 * credit must fall under, and where it stands; or that a game's credit could not be read.
 */
export function boundFail(guard: Guard): Fail {
  if (guard.credit === null) return fail("ตรวจเครดิตในเกม Pussy888 / 918Kiss ไม่ได้ในตอนนี้ ลองใหม่อีกครั้ง");
  return fail("คุณติดเงื่อนไขอยู่ ต้องมีเครดิตเหลือน้อยกว่า {line} เครดิตก่อน จึงจะรับเครดิตเพิ่มได้ (ตอนนี้ {credit} เครดิต)", {
    line: baht(guard.settings.threshold),
    credit: baht(guard.credit),
  });
}

/**
 * Cashback or referral earnings to the main wallet (playable at once), only while the member's credit is under the
 * credit guard's line. Claiming puts the member under its condition, with the withdrawal cap the settings give it
 * (what was claimed times rewards.cashbackCapX / affiliateCapX). `cap`: that cap in stored units, null for none.
 */
export async function claimReward(userId: number, from: "cashback" | "affiliate", now = Date.now()): Promise<{ ok: true; amount: number; cap: number | null } | Fail> {
  const col = from === "cashback" ? "cashback_balance" : "affiliate_balance";
  const type = from === "cashback" ? "cashback_claim" : "aff_transfer";
  if (await memberBlocked(userId)) return fail(BLOCKED_MESSAGE);
  const { rewards } = await getSettings();
  const capX = Number((from === "cashback" ? rewards.cashbackCapX : rewards.affiliateCapX) ?? 0);
  return guarded(
    userId,
    async (guard): Promise<{ ok: true; amount: number; cap: number | null } | Fail> => {
      const row = await q1<{ v: number }>(`SELECT ${col} AS v FROM users WHERE id = ? FOR UPDATE`, userId);
      const amount = Number(row?.v ?? 0);
      if (amount < 1_00) return fail("ยอดที่รับได้ต้องมีอย่างน้อย 1 เครดิต");
      // Under a condition, or at or above the line: the earnings stay where they are until the member is under it.
      if (guard.bound) return boundFail(guard);
      if (bonusBlocked(guard.settings, from, guard.credit)) return lineFail(from, guard.settings.threshold, guard.credit);
      const cap = withdrawCap(amount, capX);
      await move(userId, from, -amount, type, { note: "โอนเข้ากระเป๋าหลัก", now });
      await giveCredit(guard, userId, amount, type, { note: from === "cashback" ? "รับยอดเงินคืน" : "รับรายได้แนะนำเพื่อน", source: from, cap });
      return { ok: true as const, amount, cap: sourceOn(guard.settings, from) ? cap : null };
    },
    { now, bonusFrom: from },
  );
}

/**
 * A coupon's credit (a promotion: it puts the member under its condition, with the coupon's withdrawal cap: its value
 * times withdraw_cap_x); refused while the member is under one, or with credit at or above the credit guard's line.
 */
export async function redeemVoucher(userId: number, rawCode: string, now = Date.now()): Promise<{ ok: true; amount: number; cap: number | null } | Fail> {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,20}$/.test(code)) return fail(code ? "ไม่พบรหัสคูปองนี้" : "กรอกรหัสคูปอง");
  if (await memberBlocked(userId)) return fail(BLOCKED_MESSAGE);
  return guarded(userId, async (guard): Promise<{ ok: true; amount: number; cap: number | null } | Fail> => {
    if (guard.bound) return boundFail(guard);
    const v = await q1<{ id: number; value: number; max_uses: number; used: number; expires_at: number | null; active: number }>(
      "SELECT id, value, max_uses, used, expires_at, active FROM vouchers WHERE code = ? FOR UPDATE",
      code,
    );
    if (!v || !v.active) return fail("ไม่พบรหัสคูปองนี้");
    if (v.expires_at !== null && Number(v.expires_at) < now) return fail("คูปองนี้หมดอายุแล้ว");
    if (await q1("SELECT 1 FROM voucher_redemptions WHERE voucher_id = ? AND user_id = ?", v.id, userId)) return fail("คุณใช้คูปองนี้ไปแล้ว");
    if (Number(v.used) >= Number(v.max_uses)) return fail("คูปองนี้ถูกใช้ครบจำนวนแล้ว");
    if (bonusBlocked(guard.settings, "promotion", guard.credit)) return lineFail("coupon", guard.settings.threshold, guard.credit);
    // The coupon's withdrawal cap (the back office's migration 42; none before it).
    const capX = Number((await tolerateMissingColumn(() => q1<{ x: number }>("SELECT withdraw_cap_x AS x FROM vouchers WHERE id = ?", v.id), undefined))?.x ?? 0);
    const cap = withdrawCap(Number(v.value), capX);
    await run("INSERT INTO voucher_redemptions (voucher_id, user_id, created_at) VALUES (?, ?, ?)", v.id, userId, now);
    await run("UPDATE vouchers SET used = used + 1 WHERE id = ?", v.id);
    await giveCredit(guard, userId, Number(v.value), "voucher", { ref: code, note: `คูปอง ${code}`, source: "promotion", cap });
    return { ok: true as const, amount: Number(v.value), cap: sourceOn(guard.settings, "promotion") ? cap : null };
  }, { now, bonusFrom: "promotion" });
}

/** Whether the member has a Pussy888 or 918Kiss account (none before the back office's migration 33). */
async function hasTransferAccount(userId: number): Promise<boolean> {
  return tolerateMissingTable(async () => !!(await q1("SELECT 1 FROM transfer_accounts WHERE user_id = ? LIMIT 1", userId)), false);
}
