import type { ReactNode } from "react";
import { cx, formatMoney } from "@/lib/format";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

type RollingNumberProps = {
  value: number;
  decimals?: 0 | 2;
  prefix?: string;
  /** after the number, e.g. the unit ("credits") */
  suffix?: string;
  /** drawn before the number in place of the suffix (the credit chip); the suffix is still what screen readers hear */
  mark?: ReactNode;
  className?: string;
};

/**
 * Odometer-style number. Each digit is a vertical strip that slides to its value,
 * keyed from the right so columns persist when the number grows.
 */
export function RollingNumber({ value, decimals = 2, prefix = "", suffix = "", mark, className }: RollingNumberProps) {
  const text = formatMoney(value, decimals);
  const chars = [...text];

  return (
    <span className={cx("roll", className)}>
      <span className="sr-only">
        {prefix}
        {text}
        {suffix ? ` ${suffix}` : null}
      </span>
      <span className="roll" aria-hidden>
        {mark ? <span className="mr-[0.28em] inline-flex self-center">{mark}</span> : null}
        {prefix ? <span className="mr-[0.06em]">{prefix}</span> : null}
        {chars.map((char, i) => {
          const position = chars.length - i;
          if (char >= "0" && char <= "9") {
            return (
              <span key={`d${position}`} className="roll-digit">
                <span className="roll-strip" style={{ transform: `translateY(${-Number(char) * 10}%)` }}>
                  {DIGITS.map((digit) => (
                    <span key={digit}>{digit}</span>
                  ))}
                </span>
              </span>
            );
          }
          return <span key={`s${position}`}>{char}</span>;
        })}
        {suffix && !mark ? <span className="ml-[0.25em]">{suffix}</span> : null}
      </span>
    </span>
  );
}
