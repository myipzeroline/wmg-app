"use client";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/i18n/client";
import { useReducedMotion } from "@/lib/motion";
import type { Banner } from "@/server/public";
import { useAppState } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { imageSrc } from "@/lib/media-ref";
import { Emoji } from "../emoji";
import { LiveEmoji } from "../live-emoji";

/** A banner from the back office as a slide, drawn as on PussyMobi: its tone in this site's palette, and emoji. */
type PromoSlide = {
  id: string;
  tag: string;
  title: string;
  /** The title as staff wrote it: a [bracketed] phrase stays on one line when it fits. */
  heading: string;
  body: string;
  cta: string;
  action: { kind: "register" } | { kind: "link"; href: string; external: boolean };
  tone: "ruby" | "wine" | "gold" | "plum";
  /** Fluent emoji (/public/emoji): the main one floats (and comes alive when it can), the accent sits at its foot */
  art: { main: string; accent: string };
  image: string | null;
  showText: boolean;
};

const TONES: Record<Banner["tone"], PromoSlide["tone"]> = { violet: "plum", gold: "gold", red: "ruby", night: "wine" };
/** The back office's art choices, as PussyMobi draws them. */
const ART: Record<string, PromoSlide["art"]> = {
  gift: { main: "wrapped-gift", accent: "coin" },
  envelope: { main: "money-with-wings", accent: "coin" },
  "phone-check": { main: "bank", accent: "coin" },
  "phone-share": { main: "handshake", accent: "wrapped-gift" },
  trophy: { main: "trophy", accent: "glowing-star" },
  coins: { main: "money-bag", accent: "coin" },
};
/** Addresses of the old member site, as banners may still carry them, and where they live now. */
const MOVED: Record<string, string> = {
  "/cashback": "/wallet#rewards",
  "/affiliate": "/#referral",
  "/wallet/deposit": "/wallet#deposit",
  "/wallet/withdraw": "/wallet#withdraw",
  "/activities": "/#wheel",
  "/vouchers": "/wallet#rewards",
};

function toSlide(b: Banner): PromoSlide {
  const plain = (s: string) => s.replace(/[[\]]/g, "");
  const external = /^https?:\/\//.test(b.href);
  const register = b.href === "/register";
  return {
    id: `b${b.id}`,
    tag: b.tag,
    title: plain(b.title),
    heading: b.title,
    body: b.subtitle,
    cta: b.cta || "ดูรายละเอียด",
    action: register ? { kind: "register" } : { kind: "link", href: external ? b.href : (MOVED[b.href] ?? b.href), external },
    tone: TONES[b.tone] ?? "ruby",
    art: ART[b.art] ?? ART.gift,
    image: b.image,
    showText: b.showText,
  };
}

export function PromoCarousel({ banners }: { banners: Banner[] }) {
  const slides = banners.map(toSlide);
  const reduced = useReducedMotion();
  const { member } = useAppState();
  const { openAuth } = useUI();
  const { t, href } = useI18n();
  const viewportRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [interacting, setInteracting] = useState(false);

  const autoplay = !reduced && !userPaused;
  const paused = !autoplay || interacting;

  function goTo(next: number) {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const target = (next + slides.length) % slides.length;
    viewport.scrollTo({ left: target * viewport.clientWidth, behavior: reduced ? "auto" : "smooth" });
    setIndex(target);
  }

  // Follow manual swipes once scrolling settles.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const i = Math.round(viewport.scrollLeft / viewport.clientWidth);
        setIndex(Math.min(slides.length - 1, Math.max(0, i)));
      }, 90);
    };
    viewport.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      viewport.removeEventListener("scroll", onScroll);
    };
  }, [slides.length]);

  if (slides.length === 0) return null;

  return (
    <section
      aria-roledescription="carousel"
      aria-label={t("โปรโมชั่นเด่น")}
      data-paused={paused}
      className="carousel px-4 pt-4"
      onPointerEnter={(e) => e.pointerType === "mouse" && setInteracting(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setInteracting(false)}
      onTouchStart={() => setInteracting(true)}
      onTouchEnd={() => setInteracting(false)}
      onFocus={() => setInteracting(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setInteracting(false);
      }}
    >
      <div className="relative">
        {/* The container the slides measure: their 2:1 and their title's size come from its width */}
        <div
          ref={viewportRef}
          className="no-scrollbar @container flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-2xl shadow-[0_1rem_2rem_oklch(0.05_0.03_var(--velvet-h)/0.5)]"
        >
          {slides.map((slide, i) => (
            <Slide key={slide.id} slide={slide} position={i} total={slides.length} animate={i === index && !userPaused}>
              {slide.action.kind === "register" && !member ? (
                <button type="button" onClick={() => openAuth("register")} className="absolute inset-0 z-[1]">
                  <span className="sr-only">
                    {t(slide.cta)}: {t(slide.title)}. {t(slide.body)}
                  </span>
                </button>
              ) : slide.action.kind === "link" && slide.action.external ? (
                <a href={slide.action.href} target="_blank" rel="noopener noreferrer" className="absolute inset-0 z-[1]">
                  <span className="sr-only">
                    {t(slide.cta)}: {t(slide.title)}. {t(slide.body)}
                  </span>
                </a>
              ) : (
                <Link
                  href={slide.action.kind === "link" ? href(slide.action.href) : href("/promotions")}
                  className="absolute inset-0 z-[1]"
                >
                  <span className="sr-only">
                    {t(slide.cta)}: {t(slide.title)}. {t(slide.body)}
                  </span>
                </Link>
              )}
            </Slide>
          ))}
        </div>
      </div>

      <div className="mt-1 flex items-center gap-1">
        <div className="flex flex-1 gap-1.5">
          {slides.map((slide, i) => (
            <button
              key={slide.id}
              type="button"
              onClick={() => goTo(i)}
              aria-label={t("ไปที่โปร {n}: {title}", { n: i + 1, title: t(slide.title) })}
              aria-current={i === index ? "true" : undefined}
              className="flex min-h-11 flex-1 items-center"
            >
              <span className="seg" data-state={i < index ? "done" : i === index ? "active" : "idle"}>
                <span
                  className="seg-fill"
                  onAnimationEnd={i === index && autoplay ? () => goTo(index + 1) : undefined}
                />
              </span>
            </button>
          ))}
        </div>
        {/* Swipe covers touch screens; mouse users get explicit arrows. */}
        <button
          type="button"
          onClick={() => goTo(index - 1)}
          className="ml-1 hidden size-11 shrink-0 place-items-center rounded-full text-mist transition-colors hover:bg-velvet-850 hover:text-cream pointer-fine:grid"
          aria-label={t("โปรก่อนหน้า")}
        >
          <ChevronLeft className="size-5" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => goTo(index + 1)}
          className="hidden size-11 shrink-0 place-items-center rounded-full text-mist transition-colors hover:bg-velvet-850 hover:text-cream pointer-fine:grid"
          aria-label={t("โปรถัดไป")}
        >
          <ChevronRight className="size-5" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => setUserPaused((p) => !p)}
          aria-pressed={userPaused || reduced}
          aria-label={t("หยุดเลื่อนโปรอัตโนมัติ")}
          disabled={reduced}
          className="grid size-11 shrink-0 place-items-center rounded-full text-mist transition-colors hover:text-cream disabled:opacity-40"
        >
          {userPaused || reduced ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
        </button>
      </div>
    </section>
  );
}

function Slide({
  slide,
  position,
  total,
  animate,
  children,
}: {
  slide: PromoSlide;
  position: number;
  total: number;
  /** Bring the main emoji to life while this slide is showing and the player has not paused */
  animate: boolean;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div
      role="group"
      aria-roledescription={t("สไลด์")}
      aria-label={t("{n} จาก {total}", { n: position + 1, total })}
      data-tone={slide.tone}
      // 2:1 (half the carousel's width), or taller when the words need it, and the rest of the row stretches to
      // match. A min-height grows with its content in every browser; an aspect-ratio box does only in some (Safari
      // holds it at 2:1 and cuts the words off). PussyMobi's 12rem floor sits on the words' column below, so a
      // picture alone keeps its 2:1.
      className="promo relative flex min-h-[50cqi] w-full shrink-0 snap-center snap-always flex-col justify-center overflow-clip"
    >
      {slide.image ? (
        // Uploaded in the back office; served by /media from the shared database.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageSrc(slide.image, 1200) ?? ""} alt="" className="pointer-events-none absolute inset-0 size-full object-cover" loading={position === 0 ? "eager" : "lazy"} />
      ) : null}
      {slide.image && !slide.showText ? null : (
      <>
      <div className="pointer-events-none absolute inset-y-0 right-0 w-[44%]" aria-hidden>
        <LiveEmoji
          name={slide.art.main}
          size={128}
          preload={position === 0}
          playKey={animate ? slide.id : null}
          className="float-soft absolute top-1/2 left-1/2 w-[min(8rem,80%)] -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_0.75rem_1rem_oklch(0.05_0.03_var(--velvet-h)/0.6)]"
        />
        <Emoji
          name={slide.art.accent}
          size={48}
          className="absolute bottom-[12%] left-[4%] w-11 -rotate-12 drop-shadow-[0_0.25rem_0.5rem_oklch(0.05_0.03_var(--velvet-h)/0.6)]"
        />
      </div>

      {/* Two lines of title and two of body, so every slide keeps the same shape on any phone: staff's longer words
          end in an ellipsis here and are read in full by screen readers (the slide's link) and on the offer's page.
          The title keeps the share of the slide it has on the widest one (22px of 448px), so a [bracketed] phrase
          that fits a line there fits it on a phone too, instead of breaking inside its box into a third line. */}
      <div className="relative flex min-h-48 max-w-[60%] flex-col justify-center gap-1.5 py-4 pr-2 pl-5" aria-hidden>
        {slide.tag ? <span className="w-fit rounded-full bg-gold-400 px-2.5 py-0.5 text-xs font-semibold text-gold-ink">{t(slide.tag)}</span> : null}
        <p className="gold-type line-clamp-2 font-display text-[length:clamp(1rem,5cqi,1.375rem)] leading-[1.2] font-bold">
          {/* Thai breaks between words, so "ครบทุกสนาม [จบในเว็บเดียว]" could leave "จบใน" behind on the first line */}
          {slide.heading.split(/(\[[^\]]*\])/).map((part, i) =>
            part.startsWith("[") && part.endsWith("]") ? (
              <span key={i} className="inline-block">
                {part.slice(1, -1)}
              </span>
            ) : (
              part
            ),
          )}
        </p>
        <p className="line-clamp-2 text-sm leading-snug text-cream">{t(slide.body)}</p>
        <span className="mt-1 inline-flex w-fit items-center gap-1 rounded-full bg-cream px-3 py-1 text-[0.8125rem] font-semibold text-ruby-800">
          {t(slide.cta)}
          <ChevronRight className="size-3.5" aria-hidden />
        </span>
      </div>
      </>
      )}

      {children}
    </div>
  );
}
