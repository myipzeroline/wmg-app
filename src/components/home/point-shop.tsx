"use client";

import { LoaderCircle } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { popup } from "@/lib/popup";
import { useI18n } from "@/i18n/client";
import { cx, formatMoney } from "@/lib/format";
import { useSiteInfo } from "@/lib/site-info";
import { sessionEnded, setMember, useAppState } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { redeemAction } from "@/server/actions";
import { GameIcon } from "../game-icon";
import { SectionHeading } from "../section-heading";
import { useActivityRules } from "./activity-rules";

/** Trade points for credit (packages staff set on /activities); the credit goes straight into the game. */
export function PointShop() {
  const titleId = useId();
  const site = useSiteInfo();
  const { member } = useAppState();
  const { openAuth } = useUI();
  const { t, rich } = useI18n();
  const rulesSheet = useActivityRules("shop");
  const [busy, setBusy] = useState<string | null>(null);

  const shop = site?.shop;
  if (!shop?.enabled || shop.items.length === 0) return null;

  async function redeem(id: string) {
    if (!member) {
      openAuth("login");
      return;
    }
    setBusy(id);
    try {
      const r = await redeemAction(id);
      if (!r.ok) {
        if (r.login) void sessionEnded();
        else popup.error({ title: t("แลกแต้มไม่สำเร็จ"), message: t(r.message, r.vars) });
        return;
      }
      setMember(r.member);
      popup.reward({
        title: t("แลกแต้มสำเร็จ"),
        amount: t("{amount} เครดิต", { amount: formatMoney(r.data.credit / 100, 0) }),
        message: t("เครดิตเข้าแล้ว พร้อมเล่นทุกค่าย"),
        action: { label: t("เข้าเล่นเลย"), href: "/#games" },
      });
    } catch {
      toast.error(t("เชื่อมต่อไม่สำเร็จ ลองใหม่อีกครั้ง"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section id="shop" aria-labelledby={titleId} className="scroll-mt-32 px-4 pt-10">
      <SectionHeading
        id={titleId}
        art="gifts"
        aside={
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            {member ? (
              <span className="text-sm text-mist">
                {rich("มี {n} แต้ม", { n: <strong className="font-semibold text-gold-300 tabular-nums">{member.points.toLocaleString("en-US")}</strong> })}
              </span>
            ) : null}
            {rulesSheet.button}
          </span>
        }
      >
        {t("แลกแต้มเป็นเครดิต")}
      </SectionHeading>
      <ul className="mt-4 grid grid-cols-2 gap-2">
        {shop.items.map((item) => {
          const short = member ? Math.max(0, item.points - member.points) : 0;
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => redeem(item.id)}
                disabled={busy !== null || (member !== null && short > 0)}
                className={cx(
                  "flex h-full w-full flex-col items-center gap-1 rounded-2xl border p-3 text-center transition-colors",
                  member && short === 0 ? "border-gold-600 bg-ruby-900 hover:bg-ruby-800" : "border-velvet-700 bg-velvet-900",
                )}
              >
                <GameIcon name="money-bag" size={40} className="size-10" />
                <span className="font-display text-lg font-bold text-gold-300 tabular-nums">{t("{amount} เครดิต", { amount: formatMoney(item.credit / 100, 0) })}</span>
                <span className="text-sm text-mist tabular-nums">{t("{n} แต้ม", { n: item.points.toLocaleString("en-US") })}</span>
                <span className="mt-1 inline-flex min-h-8 items-center gap-1 rounded-full bg-gold-400 px-3 text-xs font-semibold text-gold-ink">
                  {busy === item.id ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : null}
                  {/* Guests see the same label; pressing it opens the login sheet (see redeem). */}
                  {member && short > 0 ? t("ขาด {n} แต้ม", { n: short }) : t("แลกเลย")}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-dust">
        {[
          shop.perMemberDaily > 0 ? t("แลกได้วันละ {n} ครั้ง", { n: shop.perMemberDaily }) : null,
          shop.turnoverX > 0 ? t("เครดิตที่ได้ต้องทำยอดเล่น {x} เท่าก่อนถอน", { x: shop.turnoverX }) : null,
          shop.requireDeposit ? t("ต้องมียอดฝากอย่างน้อย {amount} เครดิต ใน {days} วันล่าสุด", { amount: formatMoney(shop.minDeposit / 100, 0), days: shop.withinDays }) : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {rulesSheet.sheet}
    </section>
  );
}
