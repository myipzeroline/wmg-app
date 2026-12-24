"use client";

import { Check, Copy, Lock, Share2 } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/i18n/client";
import { formatMoney } from "@/lib/format";
import { SITE, telegramShareUrl } from "@/lib/site";
import { useSiteInfo } from "@/lib/site-info";
import { useAppState } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { SectionHeading } from "../section-heading";
import { useActivityRules } from "./activity-rules";
import { InviteCardButton } from "./invite-card-sheet";
import { ArtImage } from "@/lib/theme-art-context";

const STEPS = ["แชร์ลิงก์ของคุณ", "เพื่อนสมัครและเล่น", "รับค่าคอมทุกวัน"];

export function ReferralCard() {
  const titleId = useId();
  const linkId = useId();
  const { member } = useAppState();
  const site = useSiteInfo();
  const { openAuth } = useUI();
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const rulesSheet = useActivityRules("referral");
  const rate = (site?.rewards.aff1Bp ?? 0) / 100;
  const rate2 = (site?.rewards.aff2Bp ?? 0) / 100;

  // The address this page was opened on, so the link works on any domain the site runs under.
  const origin = typeof window === "undefined" ? SITE.url : window.location.origin;
  const link = member ? `${origin}/r/${member.refCode}` : "";
  if (rate <= 0) return null;
  const displayLink = link.replace(/^https?:\/\//, "");

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast.success(t("คัดลอกลิงก์ชวนเพื่อนแล้ว"));
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t("คัดลอกไม่สำเร็จ"), { description: t("แตะที่ลิงก์ค้างไว้ แล้วเลือกคัดลอก") });
    }
  }

  return (
    <section id="referral" aria-labelledby={titleId} className="scroll-mt-32 px-4 pt-10">
      <SectionHeading id={titleId} art="megaphone" aside={rulesSheet.button}>
        {t("ชวนเพื่อน รับค่าคอม")}
      </SectionHeading>

      <div className="mt-4 overflow-hidden rounded-3xl border border-velvet-700 bg-[radial-gradient(90%_70%_at_100%_0%,oklch(0.34_calc(0.12*var(--accent-c))_var(--accent-h)/0.7),transparent_65%),var(--color-velvet-900)] p-4">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="gold-type font-display text-[1.625rem] leading-tight font-bold">
              {t("{rate}% ทุกยอดเล่น", { rate })}
            </p>
            <p className="mt-1 text-sm text-mist">
              {rate2 > 0
                ? t("ค่าคอมจากยอดเล่นของเพื่อนที่คุณชวน และ {rate2}% จากเพื่อนของเพื่อน จ่ายเข้ากระเป๋าค่าแนะนำทุกวัน", { rate2 })
                : t("ค่าคอมจากยอดเล่นของเพื่อนที่คุณชวน จ่ายเข้ากระเป๋าค่าแนะนำทุกวัน")}
            </p>
          </div>
          <ArtImage name="envelope" sizes="4.5rem" draggable={false} className="float-soft h-auto w-[4.5rem] shrink-0 drop-shadow-[0_0.5rem_0.75rem_oklch(0.06_0.02_18/0.6)]" />
        </div>

        <ol className="mt-5 grid grid-cols-3 gap-2 text-center text-[0.8125rem] leading-snug text-mist">
          {STEPS.map((step, i) => (
            <li key={step} className="flex flex-col items-center gap-1.5">
              <span className="grid size-8 place-items-center rounded-full border border-gold-600 font-semibold text-gold-300">
                {i + 1}
              </span>
              {t(step)}
            </li>
          ))}
        </ol>

        {member ? (
          <>
            <div className="mt-5 flex items-center gap-2 rounded-2xl border border-velvet-600 bg-velvet-950 p-1 pl-4">
              <label htmlFor={linkId} className="sr-only">
                {t("ลิงก์ชวนเพื่อนของคุณ")}
              </label>
              <input
                id={linkId}
                readOnly
                value={displayLink}
                onFocus={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 bg-transparent text-[0.9375rem] text-cream outline-none"
              />
              <button type="button" onClick={copy} className="btn btn-gold min-h-11 shrink-0 px-3.5 text-sm">
                {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                {copied ? t("คัดลอกแล้ว") : t("คัดลอก")}
              </button>
            </div>
            <a
              href={telegramShareUrl(link, t("มาเล่นด้วยกันที่ {site} กีฬา สล็อต คาสิโน ยิงปลา ครบจบในเว็บเดียว สมัครฟรีผ่านลิงก์นี้", { site: site?.brand.name ?? SITE.name }))}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-telegram mt-3 w-full"
            >
              <Share2 className="size-5" aria-hidden />
              {t("แชร์ให้เพื่อนทาง Telegram")}
            </a>
            <InviteCardButton link={link} code={member.refCode} />
            <dl className="mt-4 grid grid-cols-2 border-t border-velvet-700 pt-4 text-center">
              <div>
                <dt className="text-xs text-dust">{t("เพื่อนที่ชวนแล้ว")}</dt>
                <dd className="mt-0.5 text-lg font-semibold text-cream tabular-nums">
                  {t("{count} คน", { count: member.invited })}
                </dd>
              </div>
              <div className="border-l border-velvet-700">
                <dt className="text-xs text-dust">{t("ค่าคอมเดือนนี้")}</dt>
                <dd className="mt-0.5 text-lg font-semibold text-gold-300 tabular-nums">
                  {t("{amount} เครดิต", { amount: formatMoney(member.commissionMonth / 100) })}
                </dd>
              </div>
            </dl>
          </>
        ) : (
          // Where the member's link will sit: a quiet placeholder rather than one more sign-up button
          <button
            type="button"
            onClick={() => openAuth("register")}
            className="mt-5 flex min-h-12 w-full items-center gap-2.5 rounded-2xl border border-dashed border-velvet-600 bg-velvet-950/60 px-4 py-3 text-left text-sm text-mist transition-colors hover:border-gold-700 hover:text-cream"
          >
            <Lock className="size-4 shrink-0 text-dust" aria-hidden />
            {t("ลิงก์ชวนเพื่อนของคุณจะอยู่ตรงนี้หลังสมัคร")}
          </button>
        )}
      </div>
      {rulesSheet.sheet}
    </section>
  );
}
