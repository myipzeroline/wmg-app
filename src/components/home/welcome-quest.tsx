"use client";

import { Check, ChevronRight, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { useI18n } from "@/i18n/client";
import { cx, formatMoney } from "@/lib/format";
import { popup } from "@/lib/popup";
import { sessionEnded, setMember, useAppState, type Member } from "@/lib/store";
import { claimWelcomeAction } from "@/server/actions";
import { WELCOME_STEPS, type WelcomeStep } from "@/server/rules/activities";
import { GameIcon, type GameIconName } from "../game-icon";

const baht = (satang: number) => formatMoney(satang / 100, 0);
const DAY = 86_400_000;

/** Each step: its painted icon, and where the member goes to do it. */
const STEPS: Record<WelcomeStep, { icon: GameIconName; to: string }> = {
  bank: { icon: "wallet", to: "/wallet#withdraw" },
  deposit: { icon: "money-bag", to: "/wallet#deposit" },
  game: { icon: "slot-machine", to: "#games" },
};

/**
 * The welcome missions for a new member, right under their wallet (server/welcome): add a bank account, make a
 * first deposit of at least the amount set, play a first game, then take the reward in one press. A card that asks
 * for something, so gold-hemmed; it goes away once claimed or when the member's days run out.
 */
export function WelcomeQuest() {
  const { member } = useAppState();
  // Drawn only once the member has loaded in the browser: the server never renders the card (nor reads a clock for it)
  return member?.welcome ? <WelcomeCard w={member.welcome} /> : null;
}

function WelcomeCard({ w }: { w: NonNullable<Member["welcome"]> }) {
  const titleId = useId();
  const { t, href } = useI18n();
  const [busy, setBusy] = useState(false);
  // When the card first showed: the days left are counted from it
  const [now] = useState(() => Date.now());

  const done = WELCOME_STEPS.filter((s) => w.steps[s]).length;
  const all = done === WELCOME_STEPS.length;
  const daysLeft = w.endsAt === null ? null : Math.max(0, Math.ceil((w.endsAt - now) / DAY));
  const label: Record<WelcomeStep, string> = {
    bank: t("ผูกบัญชีธนาคาร"),
    deposit: t("ฝากเงินอย่างน้อย {amount} เครดิต", { amount: baht(w.minDeposit) }),
    game: t("เล่นเกมส์ครั้งแรก"),
  };
  const action: Record<WelcomeStep, string> = { bank: t("ผูกบัญชี"), deposit: t("ฝากเงิน"), game: t("เล่นเกมส์") };

  async function claim() {
    if (busy || !all) return;
    setBusy(true);
    try {
      const r = await claimWelcomeAction();
      if (!r.ok) {
        if (r.login) void sessionEnded();
        else popup.error({ title: t("ยังรับรางวัลไม่ได้"), message: t(r.message, r.vars) });
        return;
      }
      setMember(r.member);
      popup.reward({
        title: t("ภารกิจต้อนรับสำเร็จ"),
        amount: t("+{amount} เครดิต", { amount: baht(r.data.reward) }),
        message: w.turnoverX > 0 ? t("เครดิตเข้ากระเป๋าแล้ว ทำยอดเล่น {x} เท่าก่อนถอน", { x: w.turnoverX }) : t("เครดิตเข้ากระเป๋าแล้ว"),
      });
    } catch {
      popup.error({ title: t("ยังรับรางวัลไม่ได้"), message: t("เชื่อมต่อไม่สำเร็จ ลองใหม่อีกครั้ง") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby={titleId} className="px-4 pt-4">
      <div className="panel-gold relative overflow-hidden px-4 py-4">
        <div className="flex items-start gap-3">
          <GameIcon name="gift" size={48} className="size-12 shrink-0" />
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-display text-[1.1875rem] leading-tight text-cream">
              {t("ภารกิจต้อนรับสมาชิกใหม่")}
            </h2>
            <p className="gold-type mt-0.5 font-display text-[1.0625rem] leading-snug font-bold">{t("ทำครบ 3 อย่าง รับเครดิตฟรี {amount} เครดิต", { amount: baht(w.reward) })}</p>
          </div>
          {daysLeft !== null ? (
            <span className="shrink-0 rounded-full bg-velvet-950/70 px-2.5 py-1 text-xs text-gold-200 tabular-nums shadow-[inset_0_0_0_1px_var(--color-gold-700)]">
              {daysLeft > 0 ? t("เหลือ {n} วัน", { n: daysLeft }) : t("วันสุดท้าย")}
            </span>
          ) : null}
        </div>

        {/* How far along: one segment per step */}
        <div className="mt-3 flex gap-1" aria-hidden>
          {WELCOME_STEPS.map((s) => (
            <span key={s} className={cx("h-1.5 flex-1 rounded-full", w.steps[s] ? "bg-gold-400" : "bg-velvet-700")} />
          ))}
        </div>
        <p className="sr-only">{t("ทำแล้ว {n} จาก {total}", { n: done, total: WELCOME_STEPS.length })}</p>

        <ol className="mt-3 flex flex-col gap-2">
          {WELCOME_STEPS.map((s, i) => {
            const ok = w.steps[s];
            return (
              <li key={s} className={cx("flex min-h-12 items-center gap-3 rounded-xl px-2.5 py-1.5", ok ? "bg-velvet-950/40" : "bg-velvet-900/70")}>
                <span
                  className={cx(
                    "grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold",
                    ok ? "bg-gold-400 text-gold-ink" : "bg-velvet-800 text-mist shadow-[inset_0_0_0_1px_var(--color-velvet-600)]",
                  )}
                >
                  {ok ? <Check className="size-4" strokeWidth={3} aria-hidden /> : i + 1}
                </span>
                <GameIcon name={STEPS[s].icon} size={28} className={cx("size-7 shrink-0", ok && "opacity-60")} />
                <span className={cx("min-w-0 flex-1 text-sm leading-snug", ok ? "text-mist line-through decoration-gold-600/70" : "text-cream")}>
                  {label[s]}
                  <span className="sr-only">{ok ? ` (${t("เสร็จแล้ว")})` : ""}</span>
                </span>
                {!ok ? (
                  <Link href={STEPS[s].to.startsWith("#") ? STEPS[s].to : href(STEPS[s].to)} className="flex min-h-11 shrink-0 items-center gap-0.5 text-sm font-semibold text-gold-300 hover:text-gold-200">
                    {action[s]}
                    <ChevronRight className="size-4" aria-hidden />
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ol>

        <button type="button" onClick={() => void claim()} disabled={!all || busy} className="btn btn-lg btn-gold mt-4 w-full">
          {busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : null}
          {all ? t("รับเครดิต {amount} เครดิต", { amount: baht(w.reward) }) : t("ทำให้ครบ {n} อย่างเพื่อรับรางวัล", { n: WELCOME_STEPS.length })}
        </button>
        {w.turnoverX > 0 ? (
          <p className="mt-2 text-center text-xs text-dust">{t("เครดิตรางวัลต้องทำยอดเล่น {x} เท่า ({amount} เครดิต) ก่อนถอน", { x: w.turnoverX, amount: baht(w.reward * w.turnoverX) })}</p>
        ) : null}
      </div>
    </section>
  );
}
