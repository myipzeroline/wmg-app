"use client";

import { useId, type CSSProperties } from "react";
import { useI18n } from "@/i18n/client";
import { cx, formatMoney } from "@/lib/format";
import { useSiteInfo } from "@/lib/site-info";
import { useAppState } from "@/lib/store";
import { SectionHeading } from "../section-heading";
import { TierBadge } from "../tier-badge";
import { useActivityRules } from "./activity-rules";

const baht = (satang: number) => formatMoney(satang / 100, 0);

/**
 * VIP levels as staff set them up (back office: /activities). Lifetime game wagers lift a member
 * through the tiers; each tier has its weekly cashback rate, daily withdrawal limit and a bonus paid
 * once on reaching it. Hidden while levels are switched off.
 */
export function VipLadder() {
  const titleId = useId();
  const levels = useSiteInfo()?.levels ?? null;
  const { member } = useAppState();
  const { t, rich } = useI18n();
  const rulesSheet = useActivityRules("vip");

  if (!levels || levels.tiers.length === 0) return null;
  const tiers = levels.tiers;
  const index = member && member.level !== null ? Math.min(member.level, tiers.length - 1) : 0;
  const tier = tiers[index];
  const next = tiers[index + 1] ?? null;
  const bets = member?.totalBets ?? 0;
  const progress = member && next ? (bets - tier.minBets) / (next.minBets - tier.minBets) : 0;
  const percent = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  const toGo = next ? Math.max(0, next.minBets - bets) : 0;
  const anyBonus = tiers.some((x) => x.bonus > 0);

  return (
    <section id="vip" aria-labelledby={titleId} className="scroll-mt-32 px-4 pt-10">
      <SectionHeading id={titleId} art="crown" aside={rulesSheet.button}>
        {t("ระดับ VIP")}
      </SectionHeading>

      <div className="mt-4 rounded-3xl border border-velvet-700 bg-[linear-gradient(160deg,var(--color-velvet-850),var(--color-velvet-900)_60%)] p-4">
        <div className="flex items-center gap-3">
          <TierBadge level={index} size={52} />
          <div className="min-w-0">
            <p className="text-sm text-mist">{member ? t("ระดับของคุณ") : t("เริ่มต้นทันทีที่สมัคร")}</p>
            <p className="gold-type font-display text-[1.375rem] leading-tight font-bold">{tier.name}</p>
          </div>
        </div>

        {member && next ? (
          <div className="mt-4">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="text-mist">{t("ยอดเล่นสะสม")}</span>
              <span className="text-cream tabular-nums">
                {t("{amount} เครดิต", { amount: baht(bets) })} <span className="text-dust">/ {t("{amount} เครดิต", { amount: baht(next.minBets) })}</span>
              </span>
            </div>
            <div
              className="meter mt-2"
              role="progressbar"
              aria-label={t("ความคืบหน้าสู่ระดับ {tier}", { tier: next.name })}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <div className="meter-fill" style={{ width: `${Math.max(4, percent)}%` }} />
            </div>
            <p className="mt-2 text-sm text-mist">
              {next.bonus > 0
                ? rich("อีก {amount} เลื่อนเป็น {tier} รับโบนัส {bonus} เครดิต", {
                    amount: <strong className="font-semibold text-gold-300 tabular-nums">{t("{amount} เครดิต", { amount: baht(toGo) })}</strong>,
                    tier: next.name,
                    bonus: baht(next.bonus),
                  })
                : rich("อีก {amount} เลื่อนเป็น {tier}", {
                    amount: <strong className="font-semibold text-gold-300 tabular-nums">{t("{amount} เครดิต", { amount: baht(toGo) })}</strong>,
                    tier: next.name,
                  })}
            </p>
          </div>
        ) : null}

        <ol
          aria-label={t("ลำดับระดับ VIP")}
          className="mt-5 grid gap-1"
          style={{ gridTemplateColumns: `repeat(${tiers.length}, minmax(0, 1fr))` } as CSSProperties}
        >
          {tiers.map((x, i) => (
            <li key={i} aria-current={i === index ? "step" : undefined} className="flex flex-col items-center gap-1 text-center">
              <span
                className={cx(
                  "grid size-11 place-items-center rounded-full",
                  i === index ? "bg-velvet-700 shadow-[inset_0_0_0_2px_var(--color-gold-400)]" : "bg-velvet-950",
                )}
              >
                <TierBadge level={i} size={28} muted={i > index} />
              </span>
              <span className={cx("text-[0.6875rem] break-words", i === index ? "font-semibold text-gold-300" : i < index ? "text-mist" : "text-dust")}>
                {x.name}
              </span>
            </li>
          ))}
        </ol>

        {/* Values sit on one baseline even when a label wraps to two lines */}
        <dl className="mt-5 grid grid-cols-3 border-t border-velvet-700 pt-4 text-center">
          <div className="flex flex-col px-1">
            <dt className="text-xs text-dust">{t("คืนยอดเสีย")}</dt>
            <dd className="mt-auto pt-0.5 font-semibold text-cream tabular-nums">{formatMoney(tier.cashbackBp / 100, tier.cashbackBp % 100 ? 2 : 0)}%</dd>
          </div>
          <div className="flex flex-col border-x border-velvet-700 px-1">
            <dt className="text-xs text-dust">{t("ถอนสูงสุด/วัน")}</dt>
            <dd className="mt-auto pt-0.5 font-semibold text-cream tabular-nums">{tier.withdrawDaily > 0 ? t("{amount} เครดิต", { amount: baht(tier.withdrawDaily) }) : t("ไม่จำกัด")}</dd>
          </div>
          <div className="flex flex-col px-1">
            <dt className="text-xs text-dust">{t("เลื่อนระดับถัดไป")}</dt>
            <dd className="mt-auto pt-0.5 font-semibold text-gold-300 tabular-nums">{next ? `+${t("{amount} เครดิต", { amount: baht(next.bonus) })}` : t("สูงสุดแล้ว")}</dd>
          </div>
        </dl>

        <p className="mt-4 text-xs text-dust">
          {t("ยอดเล่นสะสมอัปเดตจากรายงานของแต่ละค่ายทุก 10 นาที ระดับไม่ลดลง")}
          {anyBonus && levels.turnoverX > 0 ? ` ${t("โบนัสเลื่อนระดับต้องทำยอดเล่น {x} เท่าก่อนถอน", { x: levels.turnoverX })}` : ""}
        </p>
      </div>
      {rulesSheet.sheet}
    </section>
  );
}
