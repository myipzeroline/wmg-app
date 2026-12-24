"use client";

import { Megaphone, Pause, Play } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { useI18n } from "@/i18n/client";
import { cx, formatMoney } from "@/lib/format";
import { useReducedMotion } from "@/lib/motion";
import type { TickerItem } from "@/server/public";

/** One colour per kind of activity, so a glance tells them apart. */
const DOT = { withdraw: "bg-gold-500", deposit: "bg-jade", wheel: "bg-coral", shop: "bg-ruby-400" } as const;

function TickerEntry({ item }: { item: TickerItem }) {
  const { t, rich } = useI18n();
  if (item.kind === "note") {
    return (
      <li className="flex shrink-0 items-center gap-2 px-4 text-sm whitespace-nowrap text-cream">
        <span className="rounded-full border border-gold-600/70 bg-ruby-800 px-2 py-px text-[0.6875rem] font-semibold text-gold-300">{t("ประกาศ")}</span>
        <span>{item.text}</span>
      </li>
    );
  }
  const amount = <strong className="font-semibold text-gold-400 tabular-nums">{t("{amount} เครดิต", { amount: formatMoney(item.amount / 100, 0) })}</strong>;
  const time = item.quick ? (item.quick.unit === "s" ? t("{n} วินาที", { n: item.quick.n }) : t("{n} นาที", { n: item.quick.n })) : null;
  const text =
    item.kind === "withdraw"
      ? time
        ? rich("ถอน {amount} สำเร็จใน {time}", { amount, time })
        : rich("ถอน {amount} สำเร็จ", { amount })
      : item.kind === "deposit"
        ? time
          ? rich("ฝาก {amount} เครดิตเข้าใน {time}", { amount, time })
          : rich("ฝาก QR {amount} เครดิตเข้าอัตโนมัติ", { amount })
        : item.kind === "wheel"
          ? rich("หมุนวงล้อได้ {amount}", { amount })
          : rich("แลกแต้มได้เครดิต {amount}", { amount });
  return (
    <li className="flex shrink-0 items-center gap-1.5 px-4 text-sm whitespace-nowrap text-mist">
      <span className={cx("size-1.5 rounded-full", DOT[item.kind])} aria-hidden />
      <span className="text-cream tabular-nums">{item.phone}</span>
      <span>{text}</span>
    </li>
  );
}

/** Seconds for one pass, from how much text there is, so the strip moves at the same reading pace however full it is. */
function passSeconds(items: TickerItem[]) {
  const chars = items.reduce((n, it) => n + (it.kind === "note" ? it.text.length : 34), 0);
  return Math.max(20, Math.round(chars * 0.14 + items.length));
}

/**
 * Real activity (paid withdrawals, QR deposits, wheel prizes, points redeemed) between staff messages,
 * masked phones, newest first. Hidden while there is nothing to show.
 */
export function WinTicker({ items }: { items: TickerItem[] }) {
  const reduced = useReducedMotion();
  const { t } = useI18n();
  const [paused, setPaused] = useState(false);
  if (items.length === 0) return null;

  return (
    <section
      aria-label={t("ความเคลื่อนไหวล่าสุด")}
      data-paused={paused}
      style={{ "--ticker-pass": `${passSeconds(items)}s` } as CSSProperties}
      // The site's news band right under the header (as on the sister site): the megaphone, then staff's
      // announcements and the real deposits, withdrawals and prizes, each with its own coloured dot
      className="ticker flex h-11 items-center gap-1 border-b border-velvet-800 bg-velvet-900 pl-3"
    >
      <Megaphone className="size-4 shrink-0 text-gold-400" aria-hidden />
      {reduced ? (
        <ul className="no-scrollbar flex min-w-0 flex-1 overflow-x-auto">
          {items.map((item, i) => (
            <TickerEntry key={`${item.id}-${i}`} item={item} />
          ))}
        </ul>
      ) : (
        <>
          <div className="fade-edges min-w-0 flex-1 overflow-hidden">
            <div className="ticker-track">
              <ul className="flex">
                {items.map((item, i) => (
                  <TickerEntry key={`${item.id}-${i}`} item={item} />
                ))}
              </ul>
              <ul className="flex" aria-hidden>
                {items.map((item, i) => (
                  <TickerEntry key={`${item.id}-${i}`} item={item} />
                ))}
              </ul>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-pressed={paused}
            aria-label={t("หยุดแถบข่าวชั่วคราว")}
            className="grid size-11 shrink-0 place-items-center text-mist transition-colors hover:text-cream"
          >
            {paused ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
          </button>
        </>
      )}
    </section>
  );
}
