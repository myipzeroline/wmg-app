import { depositMost } from "@/lib/promo-offer";

/**
 * The deposit a promotion's example on the promotions page is worked on (stored units): a round 1,000 credits, or the
 * minimum when higher. With a most deposit or a fixed withdrawal most, the deposit the promotion is built for instead:
 * the one that reaches its most bonus (up to a whole credit), never above the most a deposit may be with it
 * (lib/promo-offer depositMost) nor below its minimum.
 */
export function exampleDeposit(p: { minDeposit: number; bonusPercent: number; maxBonus: number; withdrawCapMax: number; maxDeposit: number }): number {
  const round = Math.max(p.minDeposit, 1_000_00);
  const most = depositMost(p);
  if (!(most > 0)) return round;
  const reach = p.bonusPercent > 0 && p.maxBonus > 0 ? Math.ceil((p.maxBonus * 100) / p.bonusPercent / 100) * 100 : round;
  return Math.max(p.minDeposit, Math.min(round, reach, most));
}
