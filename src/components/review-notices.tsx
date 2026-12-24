"use client";

import { useEffect } from "react";
import { useI18n } from "@/i18n/client";
import { formatMoney } from "@/lib/format";
import { popup } from "@/lib/popup";
import { refreshMember, useAppState } from "@/lib/store";
import { reviewWaitAction } from "@/server/actions";

const baht = (satang: number) => formatMoney(satang / 100, satang % 100 === 0 ? 0 : 2);

/**
 * Tells the member once, in a game popup, when staff decide a deposit or withdrawal (or a gateway pays it), on whatever
 * page they are: what this browser has already shown is remembered. While something waits for staff,
 * the member's state is asked for again every 20 seconds, so the news arrives without a reload.
 */
export function ReviewNotices() {
  const { member } = useAppState();
  const { t } = useI18n();

  useEffect(() => {
    if (!member) return;
    const key = `pm-reviews-${member.id}`;
    const seen = Number(window.localStorage.getItem(key) ?? 0);
    const latest = member.recentReviews.reduce((m, r) => Math.max(m, r.at), seen);
    if (!seen) {
      // First visit from this browser: nothing old is replayed.
      window.localStorage.setItem(key, String(latest || Date.now()));
      return;
    }
    // A popup each, oldest first: money news is the one thing a member must not miss.
    for (const r of member.recentReviews.filter((x) => x.at > seen).reverse()) {
      const amount = t("{amount} เครดิต", { amount: baht(r.amount) });
      const why = r.note ? { label: t("เหตุผล"), text: r.note } : null;
      if (r.kind === "withdraw" && r.status === "approved") {
        popup.success({ key: r.id, mood: "love", title: t("ถอนเงินสำเร็จ"), amount, message: t("โอนเข้าบัญชีของคุณแล้ว ตรวจดูได้ในแอปธนาคาร") });
      } else if (r.kind === "withdraw") {
        popup.error({ key: r.id, title: t("รายการถอนไม่ผ่าน"), amount, message: t("คืนเครดิตให้แล้ว"), detail: why });
      } else if (r.status === "approved") {
        popup.success({
          key: r.id,
          title: t("ฝากเงินสำเร็จ"),
          amount,
          message: t("เครดิตเข้าเรียบร้อย พร้อมเล่นทุกค่าย"),
          action: { label: t("เข้าเล่นเลย"), href: "/#games" },
        });
      } else {
        popup.error({
          key: r.id,
          title: t("รายการฝากไม่ผ่านการตรวจ"),
          amount,
          message: t("ถ้าโอนเงินไปแล้ว ส่งสลิปให้แอดมินตรวจได้เลย"),
          detail: why,
          action: { label: t("ติดต่อแอดมิน"), contact: true },
        });
      }
    }
    if (latest > seen) window.localStorage.setItem(key, String(latest));
  }, [member, t]);

  const waiting = !!member && (member.withdrawalsPending > 0 || member.pendingDeposit?.status === "pending");
  // What the screen knows is waiting; the whole state is read again only when staff have changed it.
  const known = member ? `${member.withdrawalsPending}|${member.pendingDeposit?.status ?? ""}` : "";
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      const r = await reviewWaitAction().catch(() => null);
      if (!r?.ok || `${r.data.withdrawalsPending}|${r.data.depositStatus ?? ""}` !== known) void refreshMember();
    }, 20_000);
    return () => clearInterval(timer);
  }, [waiting, known]);

  return null;
}
