"use client";

import { ArrowDownToLine, ArrowUpFromLine, LoaderCircle, LockKeyhole } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useId, useState, type CSSProperties, type FormEvent } from "react";
import { useI18n } from "@/i18n/client";
import { formatCredits } from "@/lib/credits";
import { cx } from "@/lib/format";
import { useTier } from "@/lib/levels";
import { useReveal } from "@/lib/reveal";
import { popup } from "@/lib/popup";
import { refreshMember, sessionEnded, setMember, totalBalance, useAppState, type Member } from "@/lib/store";
import { topUpHeldAction } from "@/server/actions";
import { depositMost, exactDeposit } from "@/lib/promo-offer";
import { useScene } from "@/lib/theme-art-context";
import { useUI } from "@/lib/ui";
import { CreditMark, Credits } from "../credits";
import { GameIcon, type GameIconName } from "../game-icon";
import { RollingNumber } from "../rolling-number";
import { TierBadge } from "../tier-badge";

/** The first-deposit offer staff switched on (lib/promo-offer pickFirstDepositOffer: a bonus, for everyone), in satang. */
export type FirstDepositOffer = { percent: number; maxBonus: number; minDeposit: number; turnoverX: number; withdrawCapX: number; withdrawCapMax: number; maxDeposit: number };

// The offer's amounts with the decimals they have (300.5 credits is not 301).
const baht = (satang: number) => formatCredits(satang);

/**
 * The member's wallet at the top of the home page: the balance, deposit and withdraw on a gold-edged card.
 * Until the server answers, a device that was signed in keeps its place (lib/member-hint).
 */
export function MemberWallet() {
  const { member, loaded } = useAppState();
  if (member) return <Wallet member={member} />;
  return loaded ? null : <div className="hero-pending mx-4 mt-4 h-[9.75rem] rounded-sm bg-velvet-900/60" aria-hidden />;
}

/**
 * The sign-up checkpoint after the games: PussyMobi's welcome scene in the theme's paint (the god of wealth,
 * the crown on its pedestal glinting, the lucky cat), then the offer and the sign-up's first field, on a
 * gold-edged card that a band of light passes over as it comes into view. The number typed here goes into the
 * sign-up sheet, so only the password is left. Visitors only; a device that was signed in hides it until the
 * server answers.
 */
export function JoinCard({ offer, providers }: { offer: FirstDepositOffer | null; providers: number }) {
  const { member } = useAppState();
  const [revealRef, reveal, onScreen] = useReveal<HTMLDivElement>();
  if (member) return null;
  return (
    <section className="hero-guest px-4 pt-10">
      <div ref={revealRef} data-reveal={reveal} data-play={onScreen} className="panel-gold join-glow relative overflow-hidden">
        <Welcome offer={offer} providers={providers} />
      </div>
    </section>
  );
}

/** Where the crown's points sit in the welcome scene (it keeps its own proportions, so these hold at any width). */
const GLINTS: CSSProperties[] = [
  { left: "50%", top: "15%" },
  { left: "39.5%", top: "28%", animationDelay: "-1.1s" },
  { left: "60.5%", top: "28%", animationDelay: "-2.2s" },
];

function Welcome({ offer, providers }: { offer: FirstDepositOffer | null; providers: number }) {
  const { t, rich } = useI18n();
  const { openAuth } = useUI();
  const titleId = useId();
  const phoneId = useId();
  const [phone, setPhone] = useState("");
  const scene = useScene("welcome");

  const conditions = offer
    ? [
        offer.maxBonus > 0 ? t("สูงสุด {amount} เครดิต", { amount: baht(offer.maxBonus) }) : null,
        exactDeposit(offer) !== null
          ? t("ฝาก {amount} เครดิตพอดีเท่านั้น", { amount: baht(offer.minDeposit) })
          : offer.minDeposit > 0
            ? t("ฝากขั้นต่ำ {amount} เครดิต", { amount: baht(offer.minDeposit) })
            : null,
        offer.turnoverX > 0 ? t("เทิร์น {x} เท่าของยอดฝาก+โบนัส", { x: offer.turnoverX }) : null,
        offer.withdrawCapX > 0 ? t("ถอนได้สูงสุด {x} เท่าของยอดฝาก", { x: offer.withdrawCapX }) : null,
        offer.withdrawCapMax > 0 ? t("ถอนได้สูงสุด {amount} เครดิต", { amount: baht(offer.withdrawCapMax) }) : null,
        depositMost(offer) > 0 && exactDeposit(offer) === null ? t("ฝากได้ไม่เกิน {amount} เครดิต", { amount: baht(depositMost(offer)) }) : null,
      ].filter((line): line is string => line !== null)
    : [];

  const proof: { icon: GameIconName; line: string }[] = [
    { icon: "coin", line: t("เครดิตเข้าอัตโนมัติ") },
    providers > 0 ? { icon: "slot-machine", line: t("{n} ค่าย", { n: providers }) } : { icon: "sparkle", line: t("ข้อมูลเข้ารหัส") },
    { icon: "chat", line: t("แอดมิน 24 ชม.") },
  ];

  const start = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    openAuth("register", phone);
  };

  return (
    <div className="relative" aria-labelledby={titleId} role="group">
      <div className="join-scene" aria-hidden>
        <Image src={scene} alt="" fill sizes="(min-width: 30rem) 28rem, 92vw" draggable={false} className="object-cover" />
        {GLINTS.map((style, i) => (
          <span key={i} className="join-glint" style={style}>
            <Sparkle className="size-3.5 fill-gold-200" />
          </span>
        ))}
      </div>

      <div className="relative -mt-5 px-5 pb-6">
        {/* Khmer stacks marks above and below the line: its headline gets more room between lines */}
        <h2 id={titleId} className="font-display text-[2.125rem] leading-[1.25] text-balance text-cream min-[400px]:text-[2.375rem] [&:lang(km)]:leading-[1.4]">
          {offer
            ? rich("รับโบนัสฝากแรก {percent}", { percent: <span className="gold-type font-bold whitespace-nowrap">{offer.percent}%</span> })
            : rich("ครบทุกค่าย {rest}", { rest: <span className="gold-type inline-block">{t("จบในบัญชีเดียว")}</span> })}
        </h2>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-pretty text-mist">
          {offer ? conditions.join(" · ") : t("สมัครด้วยเบอร์มือถือ ไม่ต้องโหลดแอป")}
        </p>

        <form onSubmit={start} noValidate className="mt-5">
          <label htmlFor={phoneId} className="block text-sm font-semibold text-gold-200">
            {t("เบอร์มือถือ")}
          </label>
          <input
            id={phoneId}
            name="phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            enterKeyHint="go"
            maxLength={16}
            placeholder="012345678"
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 12))}
            className="field-light mt-2 tabular-nums"
          />
          <button type="submit" className="btn btn-lg btn-ruby gloss mt-3 w-full font-display text-[1.1875rem] font-bold">
            {t("สมัครฟรี")}
          </button>
          <p className="mt-1 text-center text-sm text-mist">
            {t("มีบัญชีแล้ว?")}{" "}
            <button type="button" onClick={() => openAuth("login", phone)} className="min-h-11 px-1 font-semibold text-gold-300 underline decoration-gold-600 hover:text-gold-200">
              {t("เข้าสู่ระบบ")}
            </button>
          </p>
        </form>

        {/* What the visitor can count on, side by side under the form, each with its painted piece */}
        <ul className="mt-5 grid grid-cols-3 gap-2 text-center text-[0.8125rem] leading-snug text-mist">
          {proof.map(({ icon, line }) => (
            <li key={line} className="flex flex-col items-center gap-1">
              <GameIcon name={icon} size={32} className="size-8" />
              {line}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** The logo's four-pointed gold sparkle (the glints on the welcome scene's crown). */
function Sparkle({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 10 10" className={cx("shrink-0", className)}>
      <path d="M5 0Q5.6 4.4 10 5Q5.6 5.6 5 10Q4.4 5.6 0 5Q4.4 4.4 5 0Z" />
    </svg>
  );
}

function Wallet({ member }: { member: Member }) {
  const { t, href } = useI18n();
  const tier = useTier(member);

  return (
    <div className="px-4 pt-4">
      <section aria-label={t("กระเป๋าเงิน")} className="panel-gold p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-mist">{t("ยอดเงินคงเหลือ")}</p>
            <p className="mt-1.5 text-[2rem] leading-none font-semibold text-cream tabular-nums">
              <RollingNumber value={totalBalance(member) / 100} suffix={t("{amount} เครดิต", { amount: "" }).trim()} mark={<CreditMark />} />
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            {tier ? (
              <span className="flex items-center gap-1.5 rounded-sm bg-velvet-950/70 py-1 pr-2.5 pl-1.5 text-sm font-semibold text-gold-300 shadow-[inset_0_0_0_1px_var(--color-gold-700)]">
                <TierBadge level={tier.index} size={20} />
                {tier.tier.name}
              </span>
            ) : null}
            <span className="flex items-center gap-1 text-xs font-semibold text-gold-300 tabular-nums">
              <GameIcon name="coin" size={16} className="size-4" />
              {t("{n} แต้ม", { n: member.points.toLocaleString("en-US") })}
            </span>
          </div>
        </div>
        <GuardStrip member={member} />
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Link href={href("/wallet#deposit")} className="btn btn-ruby">
            <ArrowDownToLine className="size-5" aria-hidden />
            {t("ฝากเงิน")}
          </Link>
          <Link href={href("/wallet#withdraw")} className="btn btn-outline">
            <ArrowUpFromLine className="size-5" aria-hidden />
            {t("ถอนเงิน")}
          </Link>
        </div>
      </section>
    </div>
  );
}

/** The member site's words for the condition a member is under, by what put them there. */
const CONDITION: Record<string, string> = {
  promotion: "ติดเงื่อนไขโปรโมชั่น",
  cashback: "ติดเงื่อนไขยอดเสียคืน",
  affiliate: "ติดเงื่อนไขค่าแนะนำเพื่อน",
  activity: "ติดเงื่อนไขกิจกรรม",
};

/** Stored units as credits: 150000 -> "1,500", 50050 -> "500.50". */
const credits = (units: number) => (units / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });

/**
 * The credit guard on the wallet card (server/credit-guard): credit held for the member while they were under a
 * condition (deposits, prizes), which they top up themselves once their credit is under the line, and the condition
 * they are under. Hidden while there is neither.
 */
function GuardStrip({ member }: { member: Member }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const { held, heldTurnover, condition, line, cap } = member.guard ?? { held: 0, heldTurnover: 0, condition: null, line: 0, cap: null };
  if (held <= 0 && !condition) return null;
  // A note the site has no Khmer or English for (a promotion's title written in Thai) is left out.
  const noted = condition?.note ? t(condition.note, condition.noteVars) : null;
  const note = noted && !/[\u0E00-\u0E7F]/.test(noted) ? noted : null;

  async function topUp() {
    if (busy) return;
    setBusy(true);
    try {
      const r = await topUpHeldAction();
      if (!r.ok) {
        if (r.login) void sessionEnded();
        else {
          popup.error({ title: t("ยังเติมเครดิตไม่ได้"), message: t(r.message, r.vars) });
          void refreshMember();
        }
        return;
      }
      setMember(r.member);
      popup.reward({ title: t("เติมเครดิตแล้ว"), amount: t("+{amount} เครดิต", { amount: String(r.vars?.amount ?? "") }), message: t("พร้อมเล่นทุกค่าย") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 rounded-sm border border-gold-700/60 bg-velvet-950/70 p-3">
      {held > 0 ? (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-mist">{t("เครดิตรอเติม")}</p>
            <p className="mt-0.5 text-xl leading-tight font-semibold text-gold-300">
              <Credits units={held} />
            </p>
            {heldTurnover > 0 ? <p className="text-xs text-dust">{t("เติมแล้วมีเทิร์น {amount} เครดิต", { amount: credits(heldTurnover) })}</p> : null}
          </div>
          <button type="button" onClick={topUp} disabled={busy || condition !== null} className="btn btn-gold shrink-0">
            {busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <GameIcon name="coin" size={20} className="size-5" />}
            {t("เติมเครดิต")}
          </button>
        </div>
      ) : null}
      {condition ? (
        <p className={cx("flex items-start gap-2 text-sm leading-snug text-mist", held > 0 && "mt-2.5")}>
          <LockKeyhole className="mt-0.5 size-4 shrink-0 text-gold-400" aria-hidden />
          <span className="min-w-0">
            <span className="font-semibold text-cream">{t(CONDITION[condition.source] ?? "ติดเงื่อนไขอยู่")}</span>
            {note ? <span className="text-mist"> · {note}</span> : null}
            <span className="block text-pretty">
              {held > 0
                ? t("เติมได้เมื่อเครดิตเหลือน้อยกว่า {line} เครดิต", { line: credits(line) })
                : member.turnoverRequired > 0
                  ? t("ยังมีเทิร์นจากโบนัส ฝากเพิ่มได้เมื่อเล่นครบ หรือเมื่อเครดิตเหลือน้อยกว่า {line} เครดิต", { line: credits(line) })
                  : t("ยอดฝากจะเข้าเครดิตรอเติม จนกว่าเครดิตเหลือน้อยกว่า {line} เครดิต", { line: credits(line) })}
            </span>
            {cap ? <span className="block text-pretty text-gold-300">{t("อั้นถอน: ถอนได้สูงสุดอีก {credits} เครดิต", { credits: credits(cap.left) })}</span> : null}
          </span>
        </p>
      ) : null}
    </div>
  );
}
