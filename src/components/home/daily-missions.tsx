"use client";

import { Check } from "lucide-react";
import { useId, useState } from "react";
import { useI18n } from "@/i18n/client";
import { cx, formatMoney } from "@/lib/format";
import { popup } from "@/lib/popup";
import { useSiteInfo } from "@/lib/site-info";
import { sessionEnded, setMember, useAppState } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { claimMissionAction } from "@/server/actions";
import { missionTitle } from "@/lib/missions";
import { missionProgress, type MissionKind } from "@/server/rules/activities";
import type { SiteInfo } from "@/server/public";
import { GameIcon, type GameIconName } from "../game-icon";
import { SectionHeading } from "../section-heading";
import { useActivityRules } from "./activity-rules";

/** Satang as baht, whole unless there are satang: 30000 → "฿300" */
const creditsOf = (t: (key: string, vars?: Record<string, string | number>) => string) => (satang: number) =>
  t("{amount} เครดิต", { amount: formatMoney(satang / 100, satang % 100 === 0 ? 0 : 2) });

const ICON: Record<MissionKind, GameIconName> = { deposit: "wallet", play: "slot-machine", checkin: "calendar", spin: "wheel" };

/** Where a mission not reached yet is done. */
const GO: Record<MissionKind, { label: string; href: string }> = {
  deposit: { label: "ไปฝากเงิน", href: "/wallet#deposit" },
  play: { label: "ไปเล่น", href: "#games" },
  checkin: { label: "ไปเช็คอิน", href: "#checkin" },
  spin: { label: "ไปหมุน", href: "#wheel" },
};

type LiveMission = SiteInfo["missions"][number];

/**
 * Today's missions, as staff set them on /activities: each goal with its progress, its points, and a way
 * to it (deposit, play, check in, spin) until it is reached, then a claim button. Hidden while switched
 * off. Guests see the missions; any press asks them to log in.
 */
export function DailyMissions() {
  const titleId = useId();
  const site = useSiteInfo();
  const { member } = useAppState();
  const { openAuth } = useUI();
  const { t, href } = useI18n();
  const baht = creditsOf(t);
  const [pending, setPending] = useState<string | null>(null);
  const rulesSheet = useActivityRules("missions");

  const missions = site?.missions ?? [];
  if (missions.length === 0) return null;

  const facts = member
    ? { deposited: member.missions.deposited, bets: member.missions.bets, checkedIn: member.checkin.claimedToday, spins: member.wheel.spinsToday }
    : null;
  const claimed = new Set(member?.missions.claimed ?? []);
  const doneCount = missions.filter((m) => claimed.has(m.id)).length;
  const totalPoints = missions.reduce((sum, m) => sum + m.points, 0);

  async function claim(m: LiveMission) {
    if (!member) {
      openAuth("login");
      return;
    }
    if (pending) return;
    setPending(m.id);
    try {
      const r = await claimMissionAction(m.id);
      if (!r.ok) {
        if (r.login) void sessionEnded();
        else popup.error({ title: t("ยังรับแต้มไม่ได้"), message: t(r.message, r.vars) });
        return;
      }
      setMember(r.member);
      popup.reward({ title: t("ภารกิจสำเร็จ"), amount: t("+{n} แต้ม", { n: r.data.points }), message: t("ใช้แต้มหมุนกงล้อหรือแลกเครดิตได้") });
    } finally {
      setPending(null);
    }
  }

  const progressText = (m: LiveMission, value: number) =>
    m.kind === "deposit" || m.kind === "play"
      ? `${baht(value)} / ${baht(m.target)}`
      : m.kind === "checkin"
        ? value > 0
          ? t("เช็คอินแล้ว")
          : t("ยังไม่เช็คอิน")
        : t("{n}/{total} ครั้ง", { n: value, total: m.target });

  return (
    <section id="missions" aria-labelledby={titleId} className="scroll-mt-32 px-4 pt-10">
      <SectionHeading
        id={titleId}
        art="chest"
        aside={
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <span className="text-sm text-mist">
              {member ? t("สำเร็จ {done}/{total}", { done: doneCount, total: missions.length }) : t("ทำครบรับ {n} แต้ม", { n: totalPoints })}
            </span>
            {rulesSheet.button}
          </span>
        }
      >
        {t("ภารกิจวันนี้")}
      </SectionHeading>

      <ul className="mt-4 flex flex-col gap-2">
        {missions.map((m) => {
          const progress = facts ? missionProgress(m, facts) : { value: 0, done: false };
          const isClaimed = claimed.has(m.id);
          const ready = !!member && progress.done && !isClaimed;
          const title = missionTitle(m, t);
          const percent = Math.round((progress.value / m.target) * 100);
          return (
            <li
              key={m.id}
              className={cx("flex items-center gap-3 rounded-2xl border p-3", ready ? "ring-pulse border-gold-400 bg-ruby-800" : "border-velvet-700 bg-velvet-900")}
            >
              <GameIcon name={ICON[m.kind]} size={40} className={cx("size-10 shrink-0", isClaimed && "opacity-45 grayscale-[40%]")} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 leading-snug">
                  <span className="font-semibold text-cream">{title}</span>
                  <span className="text-sm font-semibold text-gold-300 tabular-nums">{t("+{n} แต้ม", { n: m.points })}</span>
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <div
                    role="progressbar"
                    aria-label={t("ความคืบหน้า {title}", { title })}
                    aria-valuemin={0}
                    aria-valuemax={m.target}
                    aria-valuenow={progress.value}
                    className="h-1.5 flex-1 overflow-hidden rounded-full bg-velvet-950"
                  >
                    <div className={cx("h-full rounded-full", progress.done ? "bg-jade" : "bg-gold-400")} style={{ width: `${percent}%` }} />
                  </div>
                  <span className="shrink-0 text-xs text-mist tabular-nums">{member ? progressText(m, progress.value) : null}</span>
                </div>
              </div>
              <div className="shrink-0">
                {isClaimed ? (
                  <span className="inline-flex min-h-11 items-center gap-1 px-1 text-sm font-semibold text-jade">
                    <Check className="size-4" strokeWidth={3} aria-hidden />
                    {t("รับแล้ว")}
                  </span>
                ) : ready ? (
                  <button type="button" disabled={pending !== null} onClick={() => void claim(m)} className="btn btn-gold min-h-11 px-3 text-sm">
                    {t("รับแต้ม")}
                  </button>
                ) : member ? (
                  <a href={href(GO[m.kind].href)} className="btn btn-outline min-h-11 px-3 text-sm">
                    {t(GO[m.kind].label)}
                  </a>
                ) : (
                  <button type="button" onClick={() => openAuth("login")} className="btn btn-outline min-h-11 px-3 text-sm">
                    {t("เริ่มภารกิจ")}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {missions.some((m) => m.kind === "play") ? <p className="mt-3 text-xs text-dust">{t("ยอดเล่นอัปเดตทุก 10 นาที")}</p> : null}
      {rulesSheet.sheet}
    </section>
  );
}
