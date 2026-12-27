import { describe, expect, test } from "vitest";
import { withdrawLeast, withdrawUnderCap } from "./credits";

// Stored units: hundredths of a credit (500 credits = 50000).
const limits = { min: 60_00, max: 50_000_00, left: null };

describe("withdrawing everything under a withdrawal cap (อั้นถอน)", () => {
  test("no cap: everything, as a withdrawal of everything always takes", () => {
    expect(withdrawUnderCap(800_00, null, limits)).toEqual({ ok: true, units: 800_00, capped: null, cut: 0 });
  });

  test("a balance within the room left is taken whole and nothing is cut", () => {
    expect(withdrawUnderCap(300_00, 500_00, limits)).toEqual({ ok: true, units: 300_00, capped: null, cut: 0 });
  });

  test("what is above the room is cut, and the room is what goes out", () => {
    expect(withdrawUnderCap(800_00, 500_00, limits)).toEqual({ ok: true, units: 500_00, capped: null, cut: 300_00 });
  });

  test("with the most per withdrawal below the room: cut to the room, take the most, the rest waits", () => {
    expect(withdrawUnderCap(800_00, 500_00, { ...limits, max: 200_00 })).toEqual({ ok: true, units: 200_00, capped: "max", cut: 300_00 });
    // The next withdrawal under the same condition has 300 of room left: nothing more is cut.
    expect(withdrawUnderCap(300_00, 300_00, { ...limits, max: 200_00 })).toEqual({ ok: true, units: 200_00, capped: "max", cut: 0 });
  });

  test("the day's limit of a VIP level still holds after the cut", () => {
    expect(withdrawUnderCap(800_00, 500_00, { ...limits, left: 100_00 })).toEqual({ ok: true, units: 100_00, capped: "day", cut: 300_00 });
  });

  test("room under the minimum withdrawal: nothing goes and nothing is cut, and the cap is why", () => {
    expect(withdrawUnderCap(800_00, 50_00, limits)).toEqual({ ok: false, short: "cap" });
    expect(withdrawUnderCap(800_00, 0, limits)).toEqual({ ok: false, short: "cap" });
  });

  test("a balance under the minimum is short of balance, cap or not", () => {
    expect(withdrawUnderCap(40_00, 500_00, limits)).toEqual({ ok: false, short: "balance" });
    expect(withdrawUnderCap(40_00, null, limits)).toEqual({ ok: false, short: "balance" });
  });

  test("in $0.10 steps: less than one credit stays in the wallet, above the room or not", () => {
    expect(withdrawUnderCap(500_90, 500_50, limits)).toEqual({ ok: true, units: 500_00, capped: null, cut: 40 });
    // 71.3 credits pay $7.10: the 0.3 credit stays.
    expect(withdrawUnderCap(71_30, null, limits)).toEqual({ ok: true, units: 71_00, capped: null, cut: 0 });
  });
});

test("the least a withdrawal can be: the minimum set, up to a whole $0.10 step, never under one step", () => {
  expect(withdrawLeast(60_00)).toBe(60_00);
  expect(withdrawLeast(60_50)).toBe(61_00);
  expect(withdrawLeast(0)).toBe(1_00);
});
