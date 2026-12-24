"use client";

import { ArrowDownToLine } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { useI18n } from "@/i18n/client";
import { awayDaysOf, isComeback } from "@/lib/comeback";
import { formatMoney } from "@/lib/format";
import { useAppState } from "@/lib/store";
import type { Promotion } from "@/server/public";
import { Sheet } from "../sheet";

const baht = (satang: number) => formatMoney(satang / 100, 0);
const SEEN = "pm-welcome-back";

/**
 * A member coming back after the days a welcome-back promotion asks without a deposit (back office: the
 * promotion's "only for members who haven't deposited in"): once a day, the home page says so and what the
 * deposit brings, with the deposit form a tap away, the promotion already picked.
 */
export function WelcomeBack({ offers }: { offers: Promotion[] }) {
  const { member } = useAppState();
  const { t } = useI18n();
  const titleId = useId();
  const [shown, setShown] = useState<{ offer: Promotion; days: number } | null>(
    null,
  );
  const [open, setOpen] = useState(false);
  const memberId = member?.id ?? null;
  const lastDeposit = member?.lastDepositAt ?? null;
  const busy = !!member?.pendingDeposit;

  useEffect(() => {
    if (memberId === null || busy) return;
    // After the page settles, and never over a sheet the member opened. Staff's sign-in popup goes first:
    // while it is up, this waits its turn.
    let timer = 0;
    const check = () => {
      if (document.documentElement.dataset.popup) {
        timer = window.setTimeout(check, 1000);
        return;
      }
      const now = Date.now();
      const offer = offers.find(
        (p) =>
          p.awayDays > 0 &&
          p.bonusPercent > 0 &&
          isComeback(lastDeposit, now, p.awayDays),
      );
      const days = awayDaysOf(lastDeposit, now);
      if (!offer || days === null || document.documentElement.dataset.sheet)
        return;
      const key = `${SEEN}:${memberId}`;
      const today = new Date(now).toDateString();
      try {
        if (localStorage.getItem(key) === today) return;
        localStorage.setItem(key, today);
      } catch {
        // Private browsing without storage: show it anyway.
      }
      setShown({ offer, days });
      setOpen(true);
    };
    timer = window.setTimeout(check, 1500);
    return () => window.clearTimeout(timer);
  }, [memberId, lastDeposit, busy, offers]);

  // The sheet stays mounted (closed) until there is something to show: opening one as it mounts would close again.
  return (
    <Sheet
      open={open}
      onClose={() => setOpen(false)}
      titleId={titleId}
      title={t("ยินดีต้อนรับกลับมา!")}
    >
      {shown ? (
        <Offer
          offer={shown.offer}
          days={shown.days}
          close={() => setOpen(false)}
        />
      ) : null}
    </Sheet>
  );
}

function Offer({
  offer,
  days,
  close,
}: {
  offer: Promotion;
  days: number;
  close: () => void;
}) {
  const { t, href } = useI18n();
  const terms = [
    offer.minDeposit > 0
      ? t("ฝากขั้นต่ำ {amount} เครดิต", { amount: baht(offer.minDeposit) })
      : null,
    offer.turnoverX > 0
      ? t("ทำยอดเล่น {x} เท่าก่อนถอน", { x: offer.turnoverX })
      : null,
  ].filter((x): x is string => x !== null);

  return (
    <>
      <p className="text-mist">
        {t("ไม่ได้เจอกัน {days} วัน คิดถึงนะ ฝากวันนี้รับโบนัสต้อนรับกลับ", { days })}
      </p>
      <div className="mt-4 rounded-md border border-gold-700 bg-[radial-gradient(90%_80%_at_50%_0%,oklch(0.34_calc(0.12*var(--accent-c))_var(--accent-h)/0.6),transparent_70%),var(--color-velvet-950)] px-4 py-4 text-center">
        <p className="text-sm font-semibold text-gold-200">{offer.title}</p>
        <p className="gold-type mt-1 font-display text-[2.25rem] leading-none font-bold tabular-nums">
          {t("โบนัส {pct}%", { pct: offer.bonusPercent })}
        </p>
        {offer.maxBonus > 0 ? (
          <p className="mt-1.5 text-sm text-cream tabular-nums">
            {t("สูงสุด {amount} เครดิต", { amount: baht(offer.maxBonus) })}
          </p>
        ) : null}
        {terms.length > 0 ? (
          <p className="mt-2 text-xs text-mist tabular-nums">
            {terms.join(" · ")}
          </p>
        ) : null}
      </div>
      <Link
        href={href(`/wallet?promo=${offer.id}#deposit`)}
        onClick={close}
        className="btn btn-gold mt-5 min-h-12 w-full"
      >
        <ArrowDownToLine className="size-5" aria-hidden />
        {t("ฝากรับโบนัส")}
      </Link>
      <button
        type="button"
        onClick={close}
        className="btn btn-ghost mt-2 min-h-11 w-full text-sm"
      >
        {t("ไว้ทีหลัง")}
      </button>
    </>
  );
}
