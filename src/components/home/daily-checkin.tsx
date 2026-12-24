"use client";

import { Check, Lock } from "lucide-react";
import { useId, useRef, useState } from "react";
import { popup } from "@/lib/popup";
import { useI18n } from "@/i18n/client";
import { cx, formatMoney } from "@/lib/format";
import { useSiteInfo } from "@/lib/site-info";
import { sessionEnded, setMember, useAppState } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { checkinAction } from "@/server/actions";
import { DEFAULT_ACTIVITIES } from "@/server/rules/activities";
import { GameIcon } from "../game-icon";
import { SectionHeading } from "../section-heading";
import { useActivityRules } from "./activity-rules";

type TileState = "claimed" | "today" | "locked";

const STATE_LABEL: Record<TileState, string> = {
  claimed: "รับแล้ว",
  today: "รับได้วันนี้",
  locked: "ยังไม่ถึงวัน",
};

/**
 * Seven days in a row earn the points staff set on /activities; the streak restarts after a missed day.
 * Always on the page: guests see it as it plays and any press asks them to log in; signed-in members
 * see the real state (closed while staff have it switched off).
 */
export function DailyCheckin() {
  const titleId = useId();
  const site = useSiteInfo();
  const { member } = useAppState();
  const { openAuth } = useUI();
  const { t, rich, href } = useI18n();
  const tileRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [popped, setPopped] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const rulesSheet = useActivityRules("checkin");

  // The back office's defaults stand in when the settings could not be read.
  const rules = site?.checkin ?? DEFAULT_ACTIVITIES.checkin;
  const open = rules.enabled;
  const closedForMember = member !== null && !open;

  const rewards = rules.rewards;
  const cycle = rewards.length;
  const c = member?.checkin;
  const todayIndex = c ? c.day - 1 : 0;
  const claimedCount = c ? (c.claimedToday ? c.day : c.day - 1) : 0;
  const needsDeposit = open && !!c && c.missing > 0;

  async function claim(index: number) {
    if (!member) {
      openAuth("login");
      return;
    }
    if (!open || !c || c.claimedToday || index !== todayIndex || needsDeposit || pending) return;
    setPending(true);
    try {
      const r = await checkinAction();
      if (!r.ok) {
        if (r.login) void sessionEnded();
        else popup.error({ title: t("ยังเช็คอินไม่ได้"), message: t(r.message, r.vars) });
        return;
      }
      setMember(r.member);
      setPopped(index);
      popup.reward({
        title: t("เช็คอินสำเร็จ"),
        amount: t("+{n} แต้ม", { n: r.data.points }),
        message: index === cycle - 1 ? t("ครบ 7 วัน พรุ่งนี้เริ่มรอบใหม่") : t("ใช้แต้มหมุนกงล้อหรือแลกเครดิตได้"),
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <section id="checkin" aria-labelledby={titleId} className="scroll-mt-32 px-4 pt-10">
      <SectionHeading
        id={titleId}
        art="calendar"
        aside={
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <span className="text-sm text-mist">
              {member
                ? rich("ต่อเนื่อง {days} วัน", { days: <strong className="font-semibold text-gold-300 tabular-nums">{claimedCount}</strong> })
                : t("สมาชิกรับแต้มฟรีทุกวัน")}
            </span>
            {rulesSheet.button}
          </span>
        }
      >
        {t("เช็คอินรายวัน")}
      </SectionHeading>

      {closedForMember ? (
        <p className="mt-3 rounded-2xl border border-velvet-700 bg-velvet-900 px-4 py-3 text-sm text-mist">{t("เช็คอินปิดอยู่ชั่วคราว")}</p>
      ) : null}

      {needsDeposit ? (
        <p className="mt-3 rounded-2xl border border-gold-700 bg-velvet-900 px-4 py-3 text-sm text-mist">
          {rich("ฝากเงินอีก {amount} ภายใน {days} วัน เพื่อเช็คอินวันนี้", {
            amount: <strong className="font-semibold text-gold-300 tabular-nums">{t("{amount} เครดิต", { amount: formatMoney(c!.missing / 100, 0) })}</strong>,
            days: rules.withinDays,
          })}{" "}
          <a href={href("/wallet#deposit")} className="font-semibold text-gold-300 underline underline-offset-4">
            {t("ฝากเงิน")}
          </a>
        </p>
      ) : null}

      <ol className="mt-4 grid grid-cols-4 gap-2">
        {rewards.map((points, i) => {
          const claimed = member !== null && i < claimedCount;
          const isToday = !claimed && i === todayIndex && !(c?.claimedToday ?? false) && !needsDeposit && !closedForMember;
          const state: TileState = claimed ? "claimed" : isToday ? "today" : "locked";
          const finalDay = i === cycle - 1;

          return (
            <li key={i} className={cx(finalDay && "col-span-2")}>
              <button
                ref={(el) => {
                  tileRefs.current[i] = el;
                }}
                type="button"
                disabled={member ? state !== "today" || pending : false}
                onClick={() => claim(i)}
                aria-label={t("วันที่ {day} {points} แต้ม {state}", { day: i + 1, points, state: t(STATE_LABEL[state]) })}
                className={cx(
                  "relative flex h-full min-h-[6.5rem] w-full flex-col items-center justify-center gap-1 rounded-2xl border p-2 text-center transition-colors",
                  state === "today" && "ring-pulse border-gold-400 bg-ruby-800 hover:bg-ruby-700",
                  state === "claimed" && "border-velvet-700 bg-velvet-850",
                  state === "locked" && "border-velvet-800 bg-velvet-900",
                )}
              >
                <span className={cx("text-xs", state === "today" ? "text-gold-200" : "text-mist")}>
                  {state === "today" ? t("วันนี้") : t("วันที่ {day}", { day: i + 1 })}
                </span>
                <GameIcon
                  name={finalDay ? "gift" : "coin"}
                  size={finalDay ? 48 : 32}
                  className={cx(finalDay ? "size-12" : "size-8", state === "claimed" && "opacity-45 grayscale-[40%]", popped === i && "coin-pop")}
                />
                <span className={cx("text-sm font-semibold tabular-nums", state === "locked" ? "text-mist" : "text-gold-300")}>
                  {t("{n} แต้ม", { n: points })}
                </span>
                {state === "today" ? <span className="rounded-full bg-gold-400 px-2 text-[0.6875rem] font-semibold text-gold-ink">{t("กดรับ")}</span> : null}
                {state === "claimed" ? (
                  <span className="absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full bg-jade text-velvet-950">
                    <Check className="size-3.5" strokeWidth={3} aria-hidden />
                  </span>
                ) : null}
                {state === "locked" ? <Lock className="absolute top-2 right-2 size-3.5 text-dust" aria-hidden /> : null}
              </button>
            </li>
          );
        })}
      </ol>
      {rules.requireDeposit ? (
        <p className="mt-3 text-xs text-dust">
          {t("เช็คอินได้เมื่อมียอดฝากรวมอย่างน้อย {amount} เครดิต ใน {days} วันล่าสุด", { amount: formatMoney(rules.minDeposit / 100, 0), days: rules.withinDays })}
        </p>
      ) : null}
      {rulesSheet.sheet}
    </section>
  );
}
