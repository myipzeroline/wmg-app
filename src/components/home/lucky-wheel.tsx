"use client";

import { LoaderCircle } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { popup } from "@/lib/popup";
import { useI18n } from "@/i18n/client";
import { burst, originOf } from "@/lib/confetti";
import { formatMoney } from "@/lib/format";
import { useReducedMotion } from "@/lib/motion";
import { useSiteInfo } from "@/lib/site-info";
import { sessionEnded, setMember, useAppState } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { spinAction } from "@/server/actions";
import { DEFAULT_ACTIVITIES } from "@/server/rules/activities";
import { GameIcon } from "../game-icon";
import { Mascot, type MascotMood } from "../mascot";
import { SectionHeading } from "../section-heading";
import { useActivityRules } from "./activity-rules";

/** The host watches the wheel: smiles while waiting, holds their breath on the spin, reacts to the result. */
const HOST_MOODS: readonly MascotMood[] = ["happy", "wow", "love", "joy", "sad"];

type Tone = "ruby" | "velvet" | "dark" | "gold";
type Result = { slot: number; prize: number; n: number };

function hostMood(result: Result | null, spinning: boolean, top: number): MascotMood {
  if (spinning) return "wow";
  if (!result) return "happy";
  if (result.prize === 0) return "sad";
  return result.prize === top ? "joy" : "love";
}

const C = 100;
const R = 86;
const round = (n: number) => Math.round(n * 100) / 100;

function point(angle: number, radius: number): [number, number] {
  const a = ((angle - 90) * Math.PI) / 180;
  return [round(C + radius * Math.cos(a)), round(C + radius * Math.sin(a))];
}

const STAR_POINTS = Array.from({ length: 10 }, (_, i) => {
  const radius = i % 2 === 0 ? 8 : 3.4;
  const a = (Math.PI / 5) * i - Math.PI / 2;
  return `${round(C + radius * Math.cos(a))},${round(C + radius * Math.sin(a))}`;
}).join(" ");

const BULBS = Array.from({ length: 16 }, (_, i) => point(i * (360 / 16) + 360 / 32, 93.5));

const TEXT_FILL: Record<Tone, { main: string; sub: string }> = {
  ruby: { main: "var(--color-cream)", sub: "var(--color-ruby-300)" },
  velvet: { main: "var(--color-gold-300)", sub: "var(--color-mist)" },
  dark: { main: "var(--color-mist)", sub: "var(--color-dust)" },
  gold: { main: "var(--color-gold-ink)", sub: "var(--color-ruby-800)" },
};

/** The back office's default wheel, shown when the settings could not be read. */
const FALLBACK_WHEEL = { ...DEFAULT_ACTIVITIES.wheel, prizes: DEFAULT_ACTIVITIES.wheel.prizes.map((p) => p.amount) };

/**
 * The lucky wheel staff set up on /activities: each spin costs points and pays credit (into the
 * game, with its turnover). The server draws the slot; the wheel only turns to it.
 * Always on the page: a guest's press asks them to log in; while staff have the wheel switched off,
 * signed-in members see it closed.
 */
export function LuckyWheel() {
  const titleId = useId();
  const gid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const site = useSiteInfo();
  const { member } = useAppState();
  const { openAuth } = useUI();
  const { t, rich } = useI18n();
  const reduced = useReducedMotion();
  const wheelRef = useRef<HTMLDivElement>(null);
  const pendingRef = useRef<Result | null>(null);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const rulesSheet = useActivityRules("wheel");

  const wheel = site?.wheel ?? FALLBACK_WHEEL;
  if (wheel.prizes.length < 2) return null;
  const open = wheel.enabled;

  const prizes = wheel.prizes;
  const seg = 360 / prizes.length;
  const top = Math.max(...prizes);
  const toneOf = (amount: number, i: number): Tone => (amount === 0 ? "dark" : amount === top ? "gold" : i % 2 === 0 ? "ruby" : "velvet");
  const slicePath = (i: number) => {
    const [x1, y1] = point(i * seg, R);
    const [x2, y2] = point((i + 1) * seg, R);
    return `M${C} ${C}L${x1} ${y1}A${R} ${R} 0 0 1 ${x2} ${y2}Z`;
  };
  const spinsLeft = open && wheel.dailyLimit > 0 && member ? Math.max(0, wheel.dailyLimit - member.wheel.spinsToday) : null;
  const short = open && member ? Math.max(0, wheel.cost - member.points) : 0;

  async function spin() {
    if (spinning) return;
    if (!member) {
      openAuth("login");
      return;
    }
    if (!open) return;
    setSpinning(true);
    setResult(null);
    let r;
    try {
      r = await spinAction();
    } catch {
      setSpinning(false);
      toast.error(t("เชื่อมต่อไม่สำเร็จ ลองใหม่อีกครั้ง"));
      return;
    }
    if (!r.ok) {
      setSpinning(false);
      if (r.login) void sessionEnded();
      else popup.error({ title: t("หมุนกงล้อไม่ได้"), message: t(r.message, r.vars) });
      return;
    }
    const won = { slot: r.data.slot, prize: r.data.prize, n: Date.now() };
    pendingRef.current = won;
    setMember(r.member);
    const jitter = (Math.random() - 0.5) * seg * 0.6;
    const center = won.slot * seg + seg / 2;
    const base = rotation - (rotation % 360);
    setRotation(base + 360 * 6 + (360 - center) + jitter);
    if (reduced) window.setTimeout(finish, 60);
  }

  function finish() {
    const won = pendingRef.current;
    if (!won) return;
    pendingRef.current = null;
    setSpinning(false);
    setResult(won);
    if (won.prize > 0 && !reduced && wheelRef.current) void burst(originOf(wheelRef.current, 0.42));
  }

  const label = (amount: number) => (amount > 0 ? t("{amount} เครดิต", { amount: formatMoney(amount / 100, 0) }) : t("ลองใหม่"));
  /** On the wheel: the number alone, its unit on the line under it (a long word would not fit a slice in every language). */
  const figure = (amount: number) => (amount > 0 ? formatMoney(amount / 100, 0) : t("ลองใหม่"));
  const sub = (amount: number) => (amount === 0 ? t("ครั้งหน้า") : amount === top ? t("รางวัลใหญ่") : t("เครดิต"));

  return (
    <section
      id="wheel"
      aria-labelledby={titleId}
      className="mt-10 scroll-mt-32 overflow-x-clip border-y border-gold-700 bg-[radial-gradient(75%_55%_at_50%_48%,var(--color-ruby-800),var(--color-velvet-950)_78%)] px-4 pb-8"
    >
      <SectionHeading
        id={titleId}
        art="wheel"
        className="border-t-0"
        aside={
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <span className="text-sm text-mist">{t("ครั้งละ {n} แต้ม", { n: wheel.cost })}</span>
            {rulesSheet.button}
          </span>
        }
      >
        {t("กงล้อนำโชค")}
      </SectionHeading>

      <div ref={wheelRef} className="wheel relative mx-auto mt-6 aspect-square w-[min(18.5rem,80vw)]" data-spinning={spinning}>
        <div
          className="wheel-rotor absolute inset-0"
          style={{ transform: `rotate(${rotation}deg)` }}
          onTransitionEnd={(event) => {
            if (event.target === event.currentTarget && event.propertyName === "transform") finish();
          }}
        >
          <svg viewBox="0 0 200 200" className="size-full drop-shadow-[0_1rem_1.5rem_oklch(0.05_0.02_18/0.7)]" aria-hidden>
            <defs>
              <radialGradient id={`${gid}-ruby`} cx="100" cy="100" r="86" gradientUnits="userSpaceOnUse">
                <stop offset="0.2" style={{ stopColor: "var(--color-ruby-500)" }} />
                <stop offset="1" style={{ stopColor: "var(--color-ruby-700)" }} />
              </radialGradient>
              <radialGradient id={`${gid}-velvet`} cx="100" cy="100" r="86" gradientUnits="userSpaceOnUse">
                <stop offset="0.2" style={{ stopColor: "var(--color-velvet-800)" }} />
                <stop offset="1" style={{ stopColor: "var(--color-velvet-900)" }} />
              </radialGradient>
              <radialGradient id={`${gid}-gold`} cx="100" cy="100" r="86" gradientUnits="userSpaceOnUse">
                <stop offset="0.2" style={{ stopColor: "var(--color-gold-300)" }} />
                <stop offset="1" style={{ stopColor: "var(--color-gold-500)" }} />
              </radialGradient>
              <linearGradient id={`${gid}-rim`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" style={{ stopColor: "var(--color-gold-300)" }} />
                <stop offset="0.45" style={{ stopColor: "var(--color-gold-600)" }} />
                <stop offset="0.7" style={{ stopColor: "var(--color-gold-400)" }} />
                <stop offset="1" style={{ stopColor: "var(--color-gold-700)" }} />
              </linearGradient>
            </defs>

            {prizes.map((amount, i) => {
              const tone = toneOf(amount, i);
              return (
                <path
                  key={i}
                  d={slicePath(i)}
                  style={{
                    fill: tone === "dark" ? "var(--color-velvet-950)" : `url(#${gid}-${tone})`,
                    stroke: "var(--color-gold-600)",
                  }}
                  strokeWidth="0.8"
                />
              );
            })}

            {prizes.map((amount, i) => {
              const angle = i * seg + seg / 2;
              const [x, y] = point(angle, 62);
              const fill = TEXT_FILL[toneOf(amount, i)];
              const main = figure(amount);
              return (
                <g key={i} transform={`rotate(${round(angle)} ${x} ${y})`}>
                  <text x={x} y={y - 1} textAnchor="middle" fontSize={main.length > 5 ? 9.5 : main.length > 4 ? 10.5 : 13} fontWeight={700} style={{ fill: fill.main }}>
                    {main}
                  </text>
                  <text x={x} y={y + 9} textAnchor="middle" fontSize={7} fontWeight={600} style={{ fill: fill.sub }}>
                    {sub(amount)}
                  </text>
                </g>
              );
            })}

            <circle cx={C} cy={C} r="93.5" fill="none" stroke={`url(#${gid}-rim)`} strokeWidth="9" />
            <circle cx={C} cy={C} r="88.6" fill="none" style={{ stroke: "var(--color-gold-700)" }} strokeWidth="1.2" />
            <g>
              {BULBS.map(([x, y]) => (
                <circle key={`${x}-${y}`} className="wheel-bulb" cx={x} cy={y} r="2.3" />
              ))}
            </g>
          </svg>
        </div>

        <svg viewBox="0 0 200 200" className="pointer-events-none absolute inset-0 size-full" aria-hidden>
          <defs>
            <linearGradient id={`${gid}-hub`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: "var(--color-gold-200)" }} />
              <stop offset="0.5" style={{ stopColor: "var(--color-gold-400)" }} />
              <stop offset="1" style={{ stopColor: "var(--color-gold-600)" }} />
            </linearGradient>
          </defs>
          <circle cx={C} cy={C} r="18" fill={`url(#${gid}-hub)`} style={{ stroke: "var(--color-gold-700)" }} strokeWidth="1" />
          <circle cx={C} cy={C} r="13" style={{ fill: "var(--color-ruby-700)", stroke: "var(--color-gold-700)" }} strokeWidth="1" />
          <polygon points={STAR_POINTS} style={{ fill: "var(--color-gold-300)" }} />
          <path d="M100 31 L91.6 14.2 A9.4 9.4 0 1 1 108.4 14.2 Z" fill={`url(#${gid}-hub)`} style={{ stroke: "var(--color-gold-700)" }} strokeWidth="1" />
          <circle cx="100" cy="10" r="3.6" style={{ fill: "var(--color-ruby-500)", stroke: "var(--color-ruby-800)" }} strokeWidth="0.8" />
        </svg>

        <Mascot
          mood={hostMood(result, spinning, top)}
          moods={HOST_MOODS}
          size={80}
          tipKey={result && result.prize > 0 ? `w${result.n}` : null}
          className="pointer-events-none absolute -right-4 -bottom-2 drop-shadow-[0_0.5rem_0.75rem_oklch(0.05_0.02_18/0.6)]"
        />
      </div>

      <p className="sr-only">{t("รางวัลในกงล้อ: {list}", { list: prizes.map((amount) => label(amount)).join(", ") })}</p>

      <div className="mx-auto mt-6 max-w-xs text-center">
        {spinning ? (
          <button type="button" disabled className="btn btn-lg btn-gold w-full">
            <LoaderCircle className="size-5 animate-spin" aria-hidden />
            {t("กำลังหมุน…")}
          </button>
        ) : (
          <>
            {result ? (
              <div role="status" className="mb-4">
                {result.prize === 0 ? (
                  <>
                    <p className="font-display text-xl text-cream">{t("รอบนี้ยังไม่ได้รางวัล")}</p>
                    <p className="mt-1 text-sm text-mist">{t("ลองหมุนใหม่ได้เมื่อแต้มพอ")}</p>
                  </>
                ) : (
                  <>
                    <p className="flex items-center justify-center gap-2 text-sm text-mist">
                      <GameIcon name="party" size={24} className="size-6" />
                      {t("ยินดีด้วย คุณได้รับ")}
                    </p>
                    <p className="gold-type mt-1 font-display text-[1.75rem] leading-tight font-bold">{t("เครดิตฟรี {amount} เครดิต", { amount: formatMoney(result.prize / 100, 0) })}</p>
                    <p className="mt-1 text-sm text-mist">{t("เครดิตเข้าแล้ว")}</p>
                  </>
                )}
              </div>
            ) : null}
            <span className="glow-pulse relative block rounded-2xl">
              {/* Guests see the same button; pressing it opens the login sheet (see spin). */}
              <button type="button" onClick={spin} disabled={!open || (member !== null && (short > 0 || spinsLeft === 0))} className="btn btn-lg btn-gold w-full">
                {open ? t("หมุน ใช้ {n} แต้ม", { n: wheel.cost }) : t("กงล้อปิดอยู่ชั่วคราว")}
              </button>
            </span>
            <p className="mt-3 text-sm text-mist">
              {!member || !open
                ? t("สะสมแต้มจากการฝากและเช็คอิน แล้วใช้แต้มหมุนลุ้นเครดิตฟรี")
                : spinsLeft === 0
                  ? t("วันนี้หมุนครบแล้ว มาหมุนใหม่พรุ่งนี้")
                  : short > 0
                    ? rich("แต้มไม่พอ ขาดอีก {n} แต้ม", { n: <strong className="text-gold-300 tabular-nums">{short}</strong> })
                    : spinsLeft !== null
                      ? t("มีแต้ม {points} วันนี้หมุนได้อีก {n} ครั้ง", { points: member.points.toLocaleString("en-US"), n: spinsLeft })
                      : t("มีแต้ม {points}", { points: member.points.toLocaleString("en-US") })}
            </p>
            {wheel.turnoverX > 0 ? <p className="mt-1 text-xs text-dust">{t("เครดิตที่ได้ต้องทำยอดเล่น {x} เท่าก่อนถอน", { x: wheel.turnoverX })}</p> : null}
          </>
        )}
      </div>
      {rulesSheet.sheet}
    </section>
  );
}
