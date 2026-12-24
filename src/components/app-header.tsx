"use client";

import type { ReactNode } from "react";
import { UserRound } from "lucide-react";
import Link from "next/link";
import { useI18n } from "@/i18n/client";
import { formatMoney } from "@/lib/format";
import { useTier } from "@/lib/levels";
import { totalBalance, useAppState } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { LanguageButton } from "./language-switcher";
import { TierBadge } from "./tier-badge";
import { SITE } from "@/lib/site";
import { BrandMark } from "./brand-mark";
import { useSiteInfo } from "@/lib/site-info";

export function AppHeader({ fx }: { fx?: ReactNode }) {
  const { member, loaded } = useAppState();
  const { openAuth, openAccount } = useUI();
  const { t, href } = useI18n();
  const tier = useTier(member);
  const brandName = useSiteInfo()?.brand.name ?? SITE.name;

  return (
    <header className="sticky top-0 z-(--z-header) flex h-16 items-center justify-between gap-3 border-b border-velvet-800 bg-velvet-900 px-4 shadow-[0_0.5rem_1.25rem_oklch(0.04_0.03_var(--velvet-h)/0.5)]">
      {/* The theme's moving light, under the logo and buttons (drawn by the layout: components/theme-fx) */}
      {fx}
      {/* The logo gives way first when a long balance needs the room */}
      <Link href={href("/")} className="wordmark -my-2 min-w-0 shrink py-2" aria-label={t("{name} หน้าแรก", { name: brandName })}>
        <BrandMark place="header" eager />
      </Link>

      <div className="flex shrink-0 items-center gap-1.5">
        <LanguageButton />
        {member ? (
          <button
            type="button"
            onClick={openAccount}
            className="flex min-h-11 items-center gap-2 rounded-md bg-velvet-950/60 py-1 pr-3 pl-1 text-sm text-gold-300 shadow-[inset_0_0_0_1px_var(--color-gold-700)] transition-colors hover:bg-velvet-850"
            aria-label={tier ? t("บัญชีของฉัน ระดับ {tier}", { tier: tier.tier.name }) : t("บัญชีของฉัน")}
          >
            <span className="grid size-9 place-items-center rounded-full bg-velvet-800 text-gold-300 shadow-[inset_0_0_0_1.5px_var(--color-gold-500)]">
              <UserRound className="size-5" aria-hidden />
            </span>
            {tier ? (
              <>
                <TierBadge level={tier.index} size={18} />
                <span className="font-semibold">{tier.tier.name}</span>
              </>
            ) : (
              <span className="font-semibold tabular-nums">
                {t("{amount} เครดิต", { amount: formatMoney(totalBalance(member) / 100, 0) })}
              </span>
            )}
          </button>
        ) : !loaded ? (
          <span className="h-11 w-44 rounded-md bg-velvet-800/60" aria-hidden />
        ) : (
          // A visitor's two ways in, side by side as on any game portal: sign in outlined in the logo's cyan, sign up in its gold
          <>
            <button
              type="button"
              onClick={() => openAuth("login")}
              className="btn min-h-11 rounded-md px-2.5 text-sm text-cream shadow-[inset_0_0_0_1.5px_var(--color-ruby-400)] hover:bg-velvet-800 min-[390px]:px-3"
            >
              {t("เข้าสู่ระบบ")}
            </button>
            <button type="button" onClick={() => openAuth("register")} className="btn btn-ruby gloss min-h-11 rounded-md px-2.5 text-sm min-[390px]:px-3">
              {t("สมัครสมาชิก")}
            </button>
          </>
        )}
      </div>
      {/* A string of lights at its foot, drawn only under the Christmas theme (globals.css) */}
      <span className="xmas-lights" aria-hidden />
    </header>
  );
}
