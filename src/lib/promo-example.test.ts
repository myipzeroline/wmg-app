import { describe, expect, test } from "vitest";
import { exampleDeposit } from "./promo-example";

// Stored units: hundredths of a credit ($1 = 10 credits: $2 = 20_00).
describe("the deposit a promotion's example on the promotions page is worked on", () => {
  test("a round 1,000 credits, or the minimum when higher", () => {
    expect(exampleDeposit({ minDeposit: 0, bonusPercent: 20, maxBonus: 500_00, withdrawCapMax: 0, maxDeposit: 0 })).toBe(1_000_00);
    expect(exampleDeposit({ minDeposit: 2_000_00, bonusPercent: 20, maxBonus: 500_00, withdrawCapMax: 0, maxDeposit: 0 })).toBe(2_000_00);
  });

  test("with a fixed withdrawal most, the deposit that reaches the most bonus: $2 get $3, withdraw at most $30 → $2", () => {
    expect(exampleDeposit({ minDeposit: 20_00, bonusPercent: 50, maxBonus: 10_00, withdrawCapMax: 300_00, maxDeposit: 0 })).toBe(20_00);
  });

  test("never above the most a deposit may be with it", () => {
    expect(exampleDeposit({ minDeposit: 0, bonusPercent: 10, maxBonus: 0, withdrawCapMax: 300_00, maxDeposit: 0 })).toBe(300_00);
  });

  test("the minimum, when the most bonus is reached below it", () => {
    expect(exampleDeposit({ minDeposit: 50_00, bonusPercent: 100, maxBonus: 10_00, withdrawCapMax: 300_00, maxDeposit: 0 })).toBe(50_00);
  });

  test("with a most deposit, never above it: $2 get $3 taking $2 only is worked on $2", () => {
    expect(exampleDeposit({ minDeposit: 20_00, bonusPercent: 50, maxBonus: 10_00, withdrawCapMax: 0, maxDeposit: 20_00 })).toBe(20_00);
    expect(exampleDeposit({ minDeposit: 0, bonusPercent: 10, maxBonus: 0, withdrawCapMax: 0, maxDeposit: 50_00 })).toBe(50_00);
  });
});
