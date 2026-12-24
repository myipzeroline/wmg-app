"use client";

import { ChevronRight, Headset, Landmark, LockKeyhole, Zap, type LucideIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useId, type ReactNode } from "react";
import { BankLogo } from "@/components/bank-logo";
import { cx } from "@/lib/format";
import { useI18n } from "@/i18n/client";
import { setUserReducedMotion, useUserReducedMotion } from "@/lib/motion";
import { SITE } from "@/lib/site";
import { telegramHandle, useSiteInfo } from "@/lib/site-info";
import { useScene } from "@/lib/theme-art-context";
import { useUI } from "@/lib/ui";
import { BANKS, BANK_NAMES } from "@/server/rules/banks";
import { BrandMark } from "./brand-mark";
import { GameIcon } from "./game-icon";

function Heading({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2 id={id} className="font-display text-base font-semibold text-cream">
      {children}
    </h2>
  );
}

/**
 * One thing the site really does to keep members safe (no badges it cannot back). With `onClick` it is
 * also the way to it (the admin card opens the contact sheet).
 */
function Assurance({ Icon, title, detail, onClick }: { Icon: LucideIcon; title: string; detail: string; onClick?: () => void }) {
  const box = "flex items-center gap-2.5 rounded-md border border-velvet-700 bg-velvet-950/60 p-2.5";
  const body = (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-velvet-800 text-gold-400">
        <Icon className="size-[1.125rem]" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block text-[0.8125rem] font-semibold text-balance text-cream">{title}</span>
        <span className="mt-0.5 block text-xs text-balance text-dust">{detail}</span>
      </span>
      {onClick ? <ChevronRight className="size-4 shrink-0 text-dust" aria-hidden /> : null}
    </>
  );
  // An odd last card spans the row, so it never sits alone in half of it.
  return onClick ? (
    <li className="last:odd:col-span-2">
      <button type="button" onClick={onClick} className={cx(box, "h-full w-full text-left transition-colors hover:border-gold-700 hover:bg-velvet-900")}>
        {body}
      </button>
    </li>
  ) : (
    <li className={cx(box, "last:odd:col-span-2")}>{body}</li>
  );
}

export function SiteFooter() {
  const { openContact } = useUI();
  const reduced = useUserReducedMotion();
  const motionLabelId = useId();
  const payId = useId();
  const safeId = useId();
  const { t, href } = useI18n();
  const site = useSiteInfo();
  const telegram = telegramHandle(site?.telegram ?? "");
  const brandName = site?.brand.name ?? SITE.name;
  const banks = site?.banks ?? BANKS.map((b) => b.code);
  const gateways = site?.gateways ?? [];
  const skyline = useScene("skyline");

  return (
    <footer className="mt-12 bg-[linear-gradient(180deg,var(--color-velvet-950),var(--color-velvet-900)_5.5rem)] px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] text-sm text-mist">
      {/* The lobby closes on its night skyline (in the theme's paint): palaces under the moon, city lights glowing down into the footer */}
      <div className="footer-skyline" aria-hidden>
        <Image src={skyline} alt="" fill sizes="(min-width: 30rem) 34rem, 140vw" draggable={false} className="object-cover" />
      </div>
      <p className="wordmark text-[1.375rem]">
        <BrandMark place="footer" />
      </p>
      <p className="mt-2 max-w-[36ch]">
        {site?.brand.tagline ?? t("ครบทุกสนาม จบในเว็บเดียว สล็อต คาสิโน กีฬา การ์ด และยิงปลา บัญชีเดียวเล่นได้ทุกค่าย สมัครด้วยเบอร์มือถือ มีแอดมินดูแลตลอด 24 ชั่วโมง")}
      </p>

      {/* How members pay: the gateway members deposit through, and every bank they can link */}
      <section aria-labelledby={payId} className="mt-7">
        <Heading id={payId}>{t("วิธีการชำระเงิน")}</Heading>
        {gateways.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {gateways.map((g) =>
              g.wordmark ? (
                // The gateway's name as its own picture, on the white it is drawn for
                <li key={g.label} className="flex flex-col items-start gap-1.5 rounded-md border border-gold-700/60 bg-velvet-950/60 p-2 pr-3.5">
                  <span className="rounded-[0.625rem] bg-white px-2.5 py-1.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={g.wordmark} alt={g.label} width={169} height={40} loading="lazy" decoding="async" className="h-7 w-auto" />
                  </span>
                  <span className="pl-0.5 text-xs text-dust">{t("ฝาก QR เข้าอัตโนมัติ")}</span>
                </li>
              ) : (
                <li key={g.label} className="flex items-center gap-2.5 rounded-md border border-gold-700/60 bg-velvet-950/60 py-2 pr-3.5 pl-2">
                  {g.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={g.logo} alt="" width={32} height={32} loading="lazy" decoding="async" className="size-8 shrink-0 object-contain" />
                  ) : null}
                  <span className="leading-tight">
                    <span className="block text-[0.8125rem] font-semibold text-cream">{g.label}</span>
                    <span className="block text-xs text-dust">{t("ฝาก QR เข้าอัตโนมัติ")}</span>
                  </span>
                </li>
              ),
            )}
          </ul>
        ) : null}
        <ul aria-label={t("ธนาคารที่รองรับ")} className="mt-3 grid grid-cols-7 gap-x-1.5 gap-y-2">
          {banks.map((code) => (
            <li key={code} className="grid place-items-center" title={t(BANK_NAMES[code] ?? code)}>
              <BankLogo code={code} size={38} className="drop-shadow-[0_2px_4px_oklch(0.05_0.02_18/0.5)]" />
              <span className="sr-only">{t(BANK_NAMES[code] ?? code)}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* What the site really does to keep money and data safe; the admin card is also the way to contact them */}
      <section aria-labelledby={safeId} className="mt-7">
        <Heading id={safeId}>{t("ความปลอดภัย")}</Heading>
        <ul className="mt-3 grid grid-cols-2 gap-2">
          <Assurance Icon={LockKeyhole} title={t("SSL ปลอดภัย")} detail={t("เชื่อมต่อแบบเข้ารหัส HTTPS")} />
          {gateways.length > 0 ? <Assurance Icon={Zap} title={t("ฝาก QR อัตโนมัติ")} detail={t("เครดิตเข้าทันที 24 ชม.")} /> : null}
          <Assurance Icon={Landmark} title={t("ถอนเข้าบัญชีของคุณ")} detail={t("โอนเข้าบัญชีที่ผูกไว้เท่านั้น")} />
          <Assurance Icon={Headset} title={t("แอดมินดูแล 24 ชม.")} detail={telegram ? `Telegram ${telegram}` : "Telegram"} onClick={openContact} />
        </ul>
      </section>

      <Link
        href={href("/help")}
        className="mt-5 flex min-h-16 items-center gap-3 rounded-md border border-gold-700 bg-velvet-950/50 px-3.5 py-2.5 transition-colors hover:bg-velvet-850"
      >
        <GameIcon name="chat" size={40} className="size-10 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-cream">{t("ศูนย์ช่วยเหลือ")}</span>
          <span className="block text-sm text-mist">{t("ฝาก ถอน บัญชี และรางวัล มีคำตอบครบ")}</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-gold-400" aria-hidden />
      </Link>

      <div className="mt-5 flex items-start gap-3 rounded-md border border-velvet-700 p-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-coral text-sm font-bold text-coral">
          18+
        </span>
        <p>
          {t(
            "สำหรับผู้มีอายุ 18 ปีขึ้นไปเท่านั้น เล่นอย่างมีสติ กำหนดงบก่อนเล่นทุกครั้ง และหยุดพักเมื่อรู้สึกว่าเล่นมากเกินไป",
          )}
        </p>
      </div>

      {/* Language is in the header and contact in the bar below and the admin card: only this setting lives here */}
      <label className="mt-5 flex min-h-12 cursor-pointer items-center justify-between gap-3 border-t border-velvet-800">
        <span id={motionLabelId}>{t("ลดภาพเคลื่อนไหว")}</span>
        <button
          type="button"
          role="switch"
          aria-checked={reduced}
          aria-labelledby={motionLabelId}
          onClick={() => setUserReducedMotion(!reduced)}
          className={cx(
            "relative h-7 w-12 shrink-0 rounded-full transition-colors",
            reduced ? "bg-gold-500" : "bg-velvet-700",
          )}
        >
          <span
            className={cx(
              "absolute top-0.5 left-0.5 size-6 rounded-full bg-cream shadow-[0_1px_3px_oklch(0.05_0.02_18/0.5)] transition-transform duration-200",
              reduced && "translate-x-5",
            )}
          />
        </button>
      </label>

      <p className="mt-6 text-xs text-dust">
        © 2026 {brandName} · {t("สงวนลิขสิทธิ์")}
      </p>
    </footer>
  );
}
