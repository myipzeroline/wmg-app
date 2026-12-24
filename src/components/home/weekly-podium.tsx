"use client";

import { ChevronRight } from "lucide-react";
import Image from "next/image";
import { useId, type CSSProperties } from "react";
import { useI18n } from "@/i18n/client";
import { cx, formatMoney } from "@/lib/format";
import { useReveal } from "@/lib/reveal";
import { useSiteInfo } from "@/lib/site-info";
import { useScene } from "@/lib/theme-art-context";
import { useClockSeconds } from "@/lib/time";
import type { TournamentBoard } from "@/server/public";
import { CreditMark } from "../credits";
import { GameIcon } from "../game-icon";
import { RollingNumber } from "../rolling-number";

/**
 * The podium's three places, drawn second, first, third; the pedestal heights follow the place, and each
 * prize's reel settles after the one below it (`reelDelay`), the champion's last.
 */
const PODIUM = [
  { index: 1, medal: "medal-2", height: "h-16", reelDelay: "220ms" },
  { index: 0, medal: "medal-1", height: "h-24", reelDelay: "480ms" },
  { index: 2, medal: "medal-3", height: "h-12", reelDelay: "0ms" },
] as const;

/**
 * How large a prize is set on its step, by how long it is written: a step is a third of the stage wide, so a long
 * prize steps down a size instead of running over the next one.
 */
function prizeSize(text: string, first: boolean) {
  const n = text.length;
  if (first) return n <= 4 ? "text-xl" : n <= 6 ? "text-lg" : n <= 8 ? "text-base" : "text-sm";
  return n <= 4 ? "text-base" : n <= 6 ? "text-sm" : "text-xs";
}

/** A prize in credits, and where its reel starts: all nines of the same length, so every digit rolls down to its own. */
function reel(satang: number) {
  const value = satang / 100;
  const decimals = satang % 100 === 0 ? 0 : 2;
  const start = Number("9".repeat(String(Math.floor(value)).length)) + (decimals ? 0.99 : 0);
  return { value, decimals, start } as const;
}

/**
 * This week's tournament as a prize stage on a gold-edged card: PussyMobi's painted stage in the theme's paint,
 * the podium standing on its floor with the first three prizes, who holds each place now (phones masked) or
 * that it is still open, and the time left. Two spotlights from the wings meet on the champion's step and gold
 * rays turn behind the gold medal; as the stage first comes into view the lights come up and the prizes roll
 * into place like reels. The whole table opens in the activity sheet (#tournament). Hidden while staff have
 * the tournament switched off.
 */
export function WeeklyPodium({ board }: { board: TournamentBoard | null }) {
  const site = useSiteInfo();
  const { t } = useI18n();
  const titleId = useId();
  const now = useClockSeconds(!!board);
  const stage = useScene("stage");
  const [stageRef, reveal, onScreen] = useReveal<HTMLDivElement>();
  const rules = site?.tournament;
  if (!board || !rules || rules.prizes.length === 0) return null;

  const secondsLeft = now === null ? null : Math.max(0, Math.floor(board.week.endsAt / 1000 - now));
  const timeLeft = (s: number) => {
    const d = Math.floor(s / 86_400);
    const h = Math.floor((s % 86_400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    return d > 0 ? t("{d} วัน {h} ชม.", { d, h }) : h > 0 ? t("{h} ชม. {m} นาที", { h, m }) : t("{m} นาที", { m });
  };

  return (
    <section aria-labelledby={titleId} className="px-4 pt-10">
      <div className="panel-gold px-4 pt-4 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2 id={titleId} className="flex items-center gap-2 font-display text-[1.3125rem] leading-tight text-cream [&:lang(km)]:leading-[1.45]">
            <GameIcon name="trophy" size={28} className="size-7 shrink-0" />
            {t("ทัวร์นาเมนต์ประจำสัปดาห์")}
          </h2>
          {secondsLeft !== null && secondsLeft > 0 ? (
            <span className="rounded-full bg-velvet-950/70 px-2.5 py-0.5 text-xs font-semibold text-gold-200 tabular-nums shadow-[inset_0_0_0_1px_var(--color-gold-700)]">
              {t("จบใน {time}", { time: timeLeft(secondsLeft) })}
            </span>
          ) : null}
        </div>

        <div ref={stageRef} data-reveal={reveal} data-play={onScreen} className="podium-stage mt-4">
          <Image src={stage} alt="" fill sizes="(min-width: 30rem) 26rem, 85vw" draggable={false} className="podium-stage-art" />
          <span className="podium-beam podium-beam-l" aria-hidden />
          <span className="podium-beam podium-beam-r" aria-hidden />
          <ol className="relative grid grid-cols-3 items-end gap-2 px-3 pt-7 pb-[8%]">
            {PODIUM.map(({ index, medal, height, reelDelay }) => {
              const prize = rules.prizes[index];
              if (prize === undefined) return <li key={index} aria-hidden />;
              const place = board.places[index];
              const first = index === 0;
              const { value, decimals, start } = reel(prize);
              return (
                <li key={index} className={cx("flex min-w-0 flex-col items-center text-center", first ? "order-2" : index === 1 ? "order-1" : "order-3")}>
                  <span className="sr-only">{t("อันดับ {rank}", { rank: index + 1 })}</span>
                  <span className="relative grid place-items-center">
                    {first ? <span className="podium-rays" aria-hidden /> : null}
                    <GameIcon name={medal} size={first ? 56 : 44} className={cx("relative", first ? "float-soft size-14" : "size-11")} />
                  </span>
                  <p className="podium-name mt-1 w-full truncate text-xs tabular-nums">{place ? place.phone : t("ยังว่าง")}</p>
                  <div className={cx("podium-step mt-1.5 w-full overflow-hidden px-1", height, first && "podium-step-first")} style={{ "--reel-delay": reelDelay } as CSSProperties}>
                    {/* Before it is seen the reel waits on its nines; until then (and without scripts) the real prize shows.
                        The credit chip stands for the word, which would not fit a step in every language. */}
                    <RollingNumber
                      value={reveal === "ready" ? start : value}
                      decimals={decimals}
                      suffix={t("{amount} เครดิต", { amount: "" }).trim()}
                      mark={<CreditMark />}
                      className={cx("max-w-full font-display leading-none font-bold", prizeSize(formatMoney(value, decimals), first), first ? "text-gold-300" : "text-gold-200")}
                    />
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <a href="#tournament" aria-haspopup="dialog" className="btn btn-outline mt-4 w-full text-[0.9375rem]">
          {t("ดูอันดับทั้งหมด")}
          <ChevronRight className="size-4" aria-hidden />
        </a>
      </div>
    </section>
  );
}
