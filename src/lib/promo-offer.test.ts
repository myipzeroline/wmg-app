import { describe, expect, test } from "vitest";
import type { Member } from "@/lib/store";
import type { Promotion } from "@/server/public";
import { pickFirstDepositOffer, promoBlock, promoSoon } from "./promo-offer";

const promo = (p: Partial<Promotion>): Promotion => ({
  id: 1,
  title: "ฝากแรก",
  summary: "",
  details: "",
  bonusPercent: 50,
  maxBonus: 10_00,
  minDeposit: 20_00,
  turnoverX: 0,
  oncePerUser: true,
  awayDays: 0,
  hours: null,
  birthday: null,
  streakDays: 0,
  withdrawCapX: 0,
  withdrawCapMax: 300_00,
  firstDepositOnly: true,
  image: null,
  ...p,
});
const member = (m: Partial<Member>): Member => ({ lastDepositAt: null, birthday: null, depositDays: [], promoClaims: {}, ...m }) as unknown as Member;

// A happy hour that is closed now (07:00 Bangkok) and opens later today.
const now = Date.UTC(2026, 11, 27, 0, 0);
const later = { from: 20 * 60, to: 22 * 60 };

describe("a first-deposit promotion on the deposit form", () => {
  test("blocked, with why, for a member with a credited deposit; open to one without", () => {
    expect(promoBlock(promo({}), member({ lastDepositAt: now - 1 }), now)?.message).toBe("โปร {title} สำหรับยอดฝากแรกเท่านั้น");
    expect(promoBlock(promo({}), member({}), now)).toBeNull();
  });

  test("never listed as coming soon to a member who already deposited", () => {
    expect(promoSoon(promo({ hours: later }), member({ lastDepositAt: now - 1 }), now)).toBe(false);
    expect(promoSoon(promo({ hours: later }), member({}), now)).toBe(true);
  });
});

describe("the offer the home page leads with", () => {
  test("a first-deposit-only promotion first, else a once-per-account one; with a bonus and open to everyone", () => {
    const once = promo({ id: 2, firstDepositOnly: false });
    const first = promo({ id: 3, oncePerUser: false });
    expect(pickFirstDepositOffer([once, first])?.id).toBe(3);
    expect(pickFirstDepositOffer([once])?.id).toBe(2);
    expect(pickFirstDepositOffer([promo({ bonusPercent: 0 }), promo({ awayDays: 30 })])).toBeNull();
  });
});
