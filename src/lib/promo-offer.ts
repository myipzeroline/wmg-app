/**
 * Which promotions a member is offered on the deposit form, and why one is not theirs now, as the server judges them
 * (server/finance promotionProblem; the back office again as it credits): coming back after a while, the hour (happy
 * hour), their birthday, a deposit streak, a first deposit. And the offer the home page leads with. Pure.
 */
import { isComeback } from "@/lib/comeback";
import { birthdayProblem, clockText, streakProblem, streakSoFar, windowNextOpen, windowOpen } from "@/lib/promo-rules";
import type { Member } from "@/lib/store";
import type { Promotion } from "@/server/public";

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
