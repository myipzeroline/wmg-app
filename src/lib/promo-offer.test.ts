import { describe, expect, test } from "vitest";
import type { Member } from "@/lib/store";
import type { Promotion } from "@/server/public";
import { depositMost, exactDeposit, pickFirstDepositOffer, promoAmountProblem, promoBlock, promoSoon } from "./promo-offer";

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
  maxDeposit: 0,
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

describe("the deposit a promotion takes, as the member types it", () => {
  // "ฝากเงิน $2 รับ $3" taking $2 only: its minimum and most deposit are both 20 credits.
  const twoOnly = { minDeposit: 20_00, maxDeposit: 20_00, withdrawCapMax: 0 };

  test("a promotion whose minimum and most deposit are the same takes that amount only", () => {
    expect(promoAmountProblem(20_00, twoOnly)).toBeNull();
    expect(promoAmountProblem(100_00, twoOnly)).toBe("exact");
    expect(promoAmountProblem(10_00, twoOnly)).toBe("exact");
    expect(exactDeposit(twoOnly)).toBe(20_00);
    expect(exactDeposit({ minDeposit: 20_00, maxDeposit: 50_00 })).toBeNull();
    expect(exactDeposit({ minDeposit: 0, maxDeposit: 0 })).toBeNull();
  });

  test("with a most deposit and a fixed withdrawal most the lower one says why; under the minimum is said too", () => {
    expect(promoAmountProblem(60_00, { minDeposit: 20_00, maxDeposit: 50_00, withdrawCapMax: 300_00 })).toBe("max");
    expect(promoAmountProblem(60_00, { minDeposit: 20_00, maxDeposit: 100_00, withdrawCapMax: 50_00 })).toBe("most");
    expect(promoAmountProblem(10_00, { minDeposit: 20_00, maxDeposit: 50_00, withdrawCapMax: 0 })).toBe("min");
    expect(promoAmountProblem(1_000_00, { minDeposit: 20_00, maxDeposit: 0, withdrawCapMax: 0 })).toBeNull();
  });

  test("the most a deposit may be with it: the lower of its most deposit and its fixed withdrawal most (0: none)", () => {
    expect(depositMost({ maxDeposit: 50_00, withdrawCapMax: 300_00 })).toBe(50_00);
    expect(depositMost({ maxDeposit: 0, withdrawCapMax: 300_00 })).toBe(300_00);
    expect(depositMost({ maxDeposit: 50_00, withdrawCapMax: 0 })).toBe(50_00);
    expect(depositMost({ maxDeposit: 0, withdrawCapMax: 0 })).toBe(0);
  });
});
