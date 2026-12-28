/**
 * Which promotions a member is offered on the deposit form, and why one is not theirs now, as the server judges them
 * (server/finance promotionProblem; the back office again as it credits): coming back after a while, the hour (happy
 * hour), their birthday, a deposit streak, a first deposit. And the offer the home page leads with. Pure.
 */
import { isComeback } from "@/lib/comeback";
import { birthdayProblem, clockText, streakProblem, streakSoFar, windowNextOpen, windowOpen } from "@/lib/promo-rules";
import type { Member } from "@/lib/store";
import type { Promotion } from "@/server/public";
import { depositOverMost } from "@/server/rules/credit-guard";

/** What these rules read of the member. */
type OfferMember = Pick<Member, "lastDepositAt" | "birthday" | "depositDays" | "promoClaims">;

export type PromoBlock = { message: string; vars?: Record<string, string | number> };

/**
 * Why a promotion can't go with a deposit made now, in words for the member (null: it can). The server checks the
 * same rules again when the deposit is made and when it is credited.
 */
export function promoBlock(p: Promotion, member: OfferMember, now: number): PromoBlock | null {
  if (p.firstDepositOnly && member.lastDepositAt !== null) return { message: "โปร {title} สำหรับยอดฝากแรกเท่านั้น" };
  if (!isComeback(member.lastDepositAt, now, p.awayDays)) return { message: "โปร {title} สำหรับสมาชิกที่ไม่ได้ฝากมา {days} วันขึ้นไป", vars: { days: p.awayDays } };
  if (!windowOpen(p.hours, now)) {
    const from = clockText(p.hours!.from);
    const to = clockText(p.hours!.to);
    const minutes = Math.max(1, Math.ceil(((windowNextOpen(p.hours, now) ?? now) - now) / 60_000));
    const h = Math.floor(minutes / 60);
    return h > 0
      ? { message: "โปร {title} เปิดเฉพาะ {from}–{to} น. เปิดอีกครั้งใน {h} ชม. {m} นาที", vars: { from, to, h, m: minutes % 60 } }
      : { message: "โปร {title} เปิดเฉพาะ {from}–{to} น. เปิดอีกครั้งใน {m} นาที", vars: { from, to, m: minutes } };
  }
  const claimed = member.promoClaims[p.id] ?? null;
  if (p.birthday) {
    const problem = birthdayProblem({ birthDate: member.birthday?.date ?? null, birthDateSetAt: member.birthday?.setAt ?? null }, p.birthday, claimed, now);
    if (problem === "noBirthday") return { message: "โปร {title} สำหรับวันเกิด กรอกวันเกิดที่แท็บบัญชีก่อน" };
    if (problem === "notNow") return { message: "โปร {title} รับได้ในช่วงวันเกิดของคุณ" };
    if (problem === "tooLate") return { message: "โปร {title}: วันเกิดต้องกรอกไว้ล่วงหน้าอย่างน้อย 30 วัน" };
    if (problem === "claimed") return { message: "คุณรับโปร {title} ของปีนี้แล้ว" };
  }
  if (p.streakDays > 0) {
    const days = new Set(member.depositDays);
    const problem = streakProblem(p.streakDays, days, claimed, now);
    if (problem === "short") return { message: "โปร {title}: ฝากติดต่อกันแล้ว {n}/{days} วัน ฝากทุกวันจนถึงวันที่ {days} เพื่อรับโบนัส", vars: { n: streakSoFar(days, now), days: p.streakDays } };
    if (problem === "claimed") return { message: "คุณรับโปร {title} รอบนี้แล้ว เริ่มนับรอบใหม่ได้เลย" };
  }
  return null;
}

/**
 * Worth telling the member about now: a happy hour later on, a streak under way, a birthday promotion to enter for.
 * Never a first-deposit promotion once they have deposited: it can't be theirs.
 */
export function promoSoon(p: Promotion, member: OfferMember, now: number): boolean {
  if (p.firstDepositOnly && member.lastDepositAt !== null) return false;
  if (!isComeback(member.lastDepositAt, now, p.awayDays)) return false;
  if (!windowOpen(p.hours, now)) return true;
  if (p.streakDays > 0) return streakProblem(p.streakDays, new Set(member.depositDays), member.promoClaims[p.id] ?? null, now) === "short";
  if (p.birthday) return !member.birthday;
  return false;
}

/**
 * The offer the top of the home page leads with: a live first-deposit-only promotion with a bonus, open to everyone (no
 * days away asked); else, as before such promotions, one a member takes once per account.
 */
export function pickFirstDepositOffer(promotions: Promotion[]): Promotion | null {
  const open = promotions.filter((p) => p.bonusPercent > 0 && p.awayDays === 0);
  return open.find((p) => p.firstDepositOnly) ?? open.find((p) => p.oncePerUser) ?? null;
}

/** The one amount a promotion takes, when its minimum and most deposit are the same (a "ฝาก $2 รับ $3"), else null. */
export function exactDeposit(p: { minDeposit: number; maxDeposit: number }): number | null {
  return p.maxDeposit > 0 && p.maxDeposit === p.minDeposit ? p.maxDeposit : null;
}

/** The most a deposit may be to take a promotion (stored units; 0: none): the lower of its most deposit and its fixed withdrawal most. */
export function depositMost(p: { maxDeposit: number; withdrawCapMax: number }): number {
  const set = [p.maxDeposit, p.withdrawCapMax].filter((n) => n > 0);
  return set.length > 0 ? Math.min(...set) : 0;
}

/**
 * Why a deposit of `asked` (what the member typed, stored units) doesn't fit what a promotion takes, or null, as the
 * back office judges it (domain/promo-bonus promoAmountProblem there): "exact", not the one amount it takes; "min",
 * under its minimum; "max", over its most deposit; "most", over its fixed withdrawal most, which would cut the
 * member's own money (rules/credit-guard depositOverMost). With both mosts, the lower one says why.
 */
export function promoAmountProblem(asked: number, p: { minDeposit: number; maxDeposit: number; withdrawCapMax: number }): "exact" | "min" | "max" | "most" | null {
  const exact = exactDeposit(p);
  if (exact !== null) return asked === exact ? null : "exact";
  if (asked < p.minDeposit) return "min";
  const overMax = p.maxDeposit > 0 && asked > p.maxDeposit;
  const overCap = depositOverMost(asked, p.withdrawCapMax);
  if (overCap && (!overMax || p.withdrawCapMax < p.maxDeposit)) return "most";
  return overMax ? "max" : null;
}
