import { getI18n } from "@/i18n/server";
import type { Win } from "@/server/public";
import { GameIcon } from "../game-icon";
import { Credits } from "@/components/credits";

const MEDALS = ["medal-1", "medal-2", "medal-3"] as const;

/**
 * The members who won most in the games over the last 7 days, from the daily game figures, as a row of
 * cards that scrolls sideways: the place, the masked phone, the amount on a gold tag. Shown once
 * there are three.
 */
export async function Winners({ winners }: { winners: Win[] }) {
  const { t } = await getI18n();
  if (winners.length < 3) return null;

  return (
    <section id="winners" aria-labelledby="winners-title" className="scroll-mt-32 pt-10">
      <div className="flex items-baseline justify-between gap-3 px-4">
        <h2 id="winners-title" className="flex items-center gap-2 font-display text-[1.3125rem] leading-tight text-cream [&:lang(km)]:leading-[1.45]">
          <GameIcon name="crown" size={28} className="size-7 shrink-0 self-center" />
          {t("อันดับผู้ชนะ")}
        </h2>
        <span className="shrink-0 text-sm text-mist">{t("7 วันล่าสุด")}</span>
      </div>
      <ol className="no-scrollbar mt-3 flex snap-x gap-3 overflow-x-auto scroll-px-4 px-4 pb-1">
        {winners.map((winner, i) => (
          <li key={winner.id} className="panel flex w-[8.25rem] shrink-0 snap-start flex-col items-center px-2 pt-3 pb-3 text-center">
            <span className="sr-only">{t("อันดับ {rank}", { rank: i + 1 })}</span>
            {i < MEDALS.length ? (
              <GameIcon name={MEDALS[i]} size={40} className="size-10" />
            ) : (
              <span aria-hidden className="grid size-10 place-items-center font-display text-lg font-bold text-gold-300">
                {i + 1}
              </span>
            )}
            <p className="mt-1.5 text-xs text-mist tabular-nums">{winner.phone}</p>
            <p className="mt-2 flex w-full justify-center rounded-full bg-gold-400 px-1.5 py-1 text-sm font-semibold text-gold-ink">
              <Credits units={winner.amount} decimals={0} />
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
