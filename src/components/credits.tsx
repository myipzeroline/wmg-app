"use client";

import { useI18n } from "@/i18n/client";
import { formatCredits } from "@/lib/credits";
import { cx } from "@/lib/format";

const STRIPES = [0, 60, 120, 180, 240, 300];

/**
 * The site's credit: a casino chip drawn at the size of the text beside it, standing in for the word in figures (a
 * balance, a prize, a price), as a currency sign does. Its body takes the colour of the theme's main button, with
 * light edge stripes, a dashed inner ring and a gold heart, so it reads as a chip in every theme and never as a
 * letter in a circle. Decorative: the figure says "credits" to screen readers itself (Credits).
 */
export function CreditMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden focusable="false" className={cx("inline-block size-[1em] shrink-0", className)}>
      <circle cx="12" cy="12" r="11.25" fill="var(--cta-top, var(--color-ruby-500))" stroke="var(--cta-edge, var(--color-ruby-800))" strokeWidth="1" />
      {STRIPES.map((angle) => (
        <rect key={angle} x="10" y="0.95" width="4" height="4.4" rx="0.8" fill="var(--color-cream)" transform={`rotate(${angle} 12 12)`} />
      ))}
      <circle cx="12" cy="12" r="6.8" fill="var(--cta-mid, var(--color-ruby-600))" stroke="var(--color-cream)" strokeWidth="1.1" strokeDasharray="1.8 1.35" />
      <circle cx="12" cy="12" r="3.3" fill="var(--color-gold-300)" />
    </svg>
  );
}

/**
 * An amount of credits as a figure: the chip, then the number. `units`: stored units (hundredths of a credit), shown
 * with the decimals they have unless `decimals` says; or `text`, already written. Screen readers hear "{amount}
 * credits" in the visitor's language.
 */
export function Credits({
  units,
  text,
  decimals,
  sign,
  className,
  markClassName,
}: {
  units?: number;
  text?: string;
  decimals?: 0 | 2;
  sign?: boolean;
  className?: string;
  markClassName?: string;
}) {
  const { t } = useI18n();
  const shown = text ?? formatCredits(units ?? 0, { decimals, sign });
  return (
    <span className={cx("inline-flex items-center gap-[0.28em] whitespace-nowrap tabular-nums", className)}>
      <CreditMark className={markClassName} />
      <span aria-hidden>{shown}</span>
      <span className="sr-only">{t("{amount} เครดิต", { amount: shown })}</span>
    </span>
  );
}
