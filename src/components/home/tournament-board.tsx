"use client";

import { useId } from "react";
import { useI18n } from "@/i18n/client";
import { cx, formatMoney } from "@/lib/format";
import { useSiteInfo } from "@/lib/site-info";
import { useAppState } from "@/lib/store";
import { useClockSeconds } from "@/lib/time";
import { useUI } from "@/lib/ui";
import type { TournamentBoard as Board } from "@/server/public";
import { GameIcon } from "../game-icon";
import { SectionHeading } from "../section-heading";
import { useActivityRules } from "./activity-rules";
import { Credits } from "@/components/credits";

/** Satang as baht, whole unless there are satang: 300000 → "฿3,000" */
const creditsOf = (t: (key: string, vars?: Record<string, string | number>) => string) => (satang: number) =>
  t("{amount} เครดิต", { amount: formatMoney(satang / 100, satang % 100 === 0 ? 0 : 2) });
const MEDALS = ["medal-1", "medal-2", "medal-3"] as const;

/**
 * This week's tournament on game wagers: every paid place with its prize (open ones too, to aim for),
 * who holds it (phones masked), the time left, and for a signed-in member where they stand. Hidden while
 * staff have it switched off. Standings follow the daily stats, every 10 minutes.
 */
export function TournamentBoard({ board }: { board: Board | null }) {
  const titleId = useId();
  const site = useSiteInfo();
  const { member } = useAppState();
  const { openAuth } = useUI();
  const { t } = useI18n();
  const baht = creditsOf(t);
  const now = useClockSeconds(!!board);
  const rulesSheet = useActivityRules("tournament");

  const rules = site?.tournament;
  if (!board || !rules) return null;

  const secondsLeft = now === null ? null : Math.max(0, Math.floor(board.week.endsAt / 1000 - now));
  const timeLeft = (s: number) => {
    const d = Math.floor(s / 86_400);
    const h = Math.floor((s % 86_400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    return d > 0 ? t("{d} วัน {h} ชม.", { d, h }) : h > 0 ? t("{h} ชม. {m} นาที", { h, m }) : t("{m} นาที", { m });
  };

  const mine = member ? board.places.find((p) => p.uid === member.id) : undefined;
  const myBets = member?.tournament.bets ?? 0;
  const full = board.places.length >= rules.prizes.length;
  // To pass the last paid place: a satang more than it, rounded up to a baht.
  const toPlace = full ? Math.ceil((board.places.at(-1)!.bets - myBets + 1) / 100) * 100 : Math.max(0, rules.minBets - myBets);

  return (
    <section id="tournament" aria-labelledby={titleId} className="scroll-mt-32 px-4 pt-10">
      <SectionHeading
        id={titleId}
        art="coins"
        aside={
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            {secondsLeft !== null && secondsLeft > 0 ? <span className="text-sm text-mist tabular-nums">{t("จบใน {time}", { time: timeLeft(secondsLeft) })}</span> : null}
            {rulesSheet.button}
          </span>
        }
      >
        {t("ทัวร์นาเมนต์ประจำสัปดาห์")}
      </SectionHeading>

      <ol className="mt-4 flex flex-col gap-1.5">
        {rules.prizes.map((prize, i) => {
          const place = board.places[i];
          const me = !!place && !!member && place.uid === member.id;
          return (
            <li
              key={i}
              className={cx("flex items-center gap-3 rounded-2xl border px-3 py-2.5", me ? "border-gold-400 bg-ruby-800" : place ? "border-velvet-700 bg-velvet-900" : "border-dashed border-velvet-700")}
            >
              <span className="grid w-8 shrink-0 place-items-center">
                {i < MEDALS.length ? <GameIcon name={MEDALS[i]} size={28} className="size-7" /> : <span className="text-sm font-semibold text-mist tabular-nums">{i + 1}</span>}
              </span>
              <span className="min-w-0 flex-1">
                {place ? (
                  <>
                    <span className="block truncate font-semibold text-cream tabular-nums">
                      {place.phone}
                      {me ? <span className="ml-2 rounded-full bg-gold-400 px-2 text-[0.6875rem] font-semibold text-gold-ink">{t("คุณ")}</span> : null}
                    </span>
                    <span className="block text-xs text-mist tabular-nums">{t("ยอดเล่น {amount}", { amount: baht(place.bets) })}</span>
                  </>
                ) : (
                  <span className="block text-sm text-dust">{t("ยังว่าง")}</span>
                )}
              </span>
              <Credits units={prize} className={cx("shrink-0 font-display text-lg font-bold", place ? "text-gold-300" : "text-gold-500")} />
            </li>
          );
        })}
      </ol>

      {member ? (
        <p className="mt-3 rounded-2xl border border-velvet-700 bg-velvet-950 px-4 py-3 text-sm text-mist">
          {t("สัปดาห์นี้คุณเล่น {amount}", { amount: baht(myBets) })}
          {" · "}
          <span className="font-semibold text-cream">
            {mine
              ? t("ตอนนี้อยู่อันดับ {n}", { n: mine.rank })
              : toPlace <= 0
                ? t("รออัปเดตอันดับ")
                : full
                ? t("เล่นอีก {amount} เพื่อขึ้นอันดับ {n}", { amount: baht(toPlace), n: rules.prizes.length })
                : t("เล่นอีก {amount} เพื่อติดอันดับ", { amount: baht(toPlace) })}
          </span>
        </p>
      ) : (
        <button type="button" onClick={() => openAuth("register")} className="btn btn-outline mt-3 min-h-11 w-full text-sm">
          {t("สมัครเพื่อร่วมแข่ง")}
        </button>
      )}
      <p className="mt-3 text-xs text-dust">{t("ยอดเล่นอัปเดตทุก 10 นาที ประกาศผลและจ่ายรางวัลหลังจบสัปดาห์")}</p>
      {rulesSheet.sheet}
    </section>
  );
}
