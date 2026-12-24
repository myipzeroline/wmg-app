"use client";

import { Check, ChevronDown, CircleCheck, CircleHelp, Lightbulb, Search, Send, UserRound } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Emoji } from "@/components/emoji";
import { GameIcon, type GameIconName } from "@/components/game-icon";
import { Mascot } from "@/components/mascot";
import { SectionHeading } from "@/components/section-heading";
import { useI18n } from "@/i18n/client";
import { cx, formatMoney } from "@/lib/format";
import { telegramChatUrl, telegramHandle, useSiteInfo } from "@/lib/site-info";
import { useAppState } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { HELP_CATEGORIES, useHelpItems, type HelpAction, type HelpBlock, type HelpCategory, type HelpItem } from "./faq";
import { HOT_QUESTIONS } from "./hot";

/**
 * The help center (/help): a host at the door with a search box, the three steps from sign-up to the first
 * game as a level map that ticks itself off, the questions by topic under a sticky topic bar, and the admin
 * on Telegram for whatever is left. A link to /help#turnover opens that answer.
 */
export function HelpCenter() {
  const { t } = useI18n();
  const items = useHelpItems();
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const terms = deferred.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const searching = terms.length > 0;
  const shown = searching ? items.filter((i) => terms.every((term) => `${i.question} ${i.text}`.toLowerCase().includes(term))) : items;
  // What the member opened or closed themself; otherwise a search that leaves one or two answers opens them.
  const [choice, setChoice] = useState<ReadonlyMap<string, boolean>>(new Map());
  const few = new Set(searching && shown.length <= 2 ? shown.map((i) => i.id) : []);
  const isOpen = (id: string) => choice.get(id) ?? few.has(id);
  const choose = (id: string, on: boolean) => setChoice((prev) => (prev.get(id) === on ? prev : new Map(prev).set(id, on)));
  const ids = items.map((i) => i.id).join(" ");

  // Opened at an answer (/help#turnover), or sent to one later: open it and bring it into view.
  useEffect(() => {
    const go = () => {
      const id = window.location.hash.slice(1);
      if (!id || !ids.split(" ").includes(id)) return;
      setQuery("");
      setChoice((prev) => new Map(prev).set(id, true));
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, [ids]);

  const categories = HELP_CATEGORIES.filter((c) => shown.some((i) => i.category === c.id));

  return (
    <div className="px-4 pt-5 pb-10">
      <Lobby query={query} setQuery={setQuery} />

      {!searching && <Quest />}

      {searching && (
        <p role="status" className="mt-5 text-sm text-mist">
          {shown.length > 0 ? t("พบ {n} คำตอบ", { n: shown.length }) : null}
        </p>
      )}

      {!searching && (
        <SectionHeading id="help-faq-title" art="chest" className="mt-8">
          {t("คำถามที่พบบ่อย")}
        </SectionHeading>
      )}

      {!searching && categories.length > 1 && <TopicBar categories={categories} />}

      {categories.map((c) => (
        <section key={c.id} id={`topic-${c.id}`} aria-labelledby={`topic-${c.id}-title`} className="scroll-mt-32 pt-6">
          <h2 id={`topic-${c.id}-title`} className="flex items-center gap-2 font-display text-[1.1875rem] leading-tight text-cream">
            <GameIcon name={c.icon} size={32} className="size-8 shrink-0" />
            {t(c.label)}
          </h2>
          <ul className="mt-3 flex flex-col gap-2.5">
            {shown
              .filter((i) => i.category === c.id)
              .map((i) => (
                <Question key={i.id} item={i} open={isOpen(i.id)} onToggle={(on) => choose(i.id, on)} />
              ))}
          </ul>
        </section>
      ))}

      {searching && shown.length === 0 && <NothingFound />}

      <StillStuck />
    </div>
  );
}

/* ---------------------------------------------------------------- The host, the search, the hot topics */

function Lobby({ query, setQuery }: { query: string; setQuery: (q: string) => void }) {
  const { t } = useI18n();
  const searchId = useId();
  return (
    <header className="relative isolate overflow-hidden rounded-[1.75rem] border border-gold-700 bg-velvet-900 px-4 pt-5 pb-4 shadow-[0_1rem_2rem_-1rem_oklch(0.06_0.02_18/0.7)]">
      {/* A spotlight behind the host, and the casino-floor glow along the bottom */}
      <span
        aria-hidden
        className="absolute -top-16 -right-12 -z-10 size-64 rounded-full bg-[radial-gradient(closest-side,oklch(0.44_calc(0.17*var(--accent-c))_calc(var(--accent-h)_+_6)/0.8),transparent)]"
      />
      <span aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-24 bg-[linear-gradient(0deg,oklch(0.1_0.03_18/0.55),transparent)]" />
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 pt-1">
          <h1 className="gold-type font-display text-[1.875rem] leading-tight font-bold">{t("ศูนย์ช่วยเหลือ")}</h1>
          <p className="mt-1.5 text-[0.9375rem] leading-snug text-mist">{t("หาคำตอบเรื่องฝาก ถอน บัญชี และรางวัลได้เองทันที ตลอด 24 ชั่วโมง")}</p>
        </div>
        <Mascot mood="hello" size={88} preload className="float-soft -mt-1 -mr-1" />
      </div>
      <form role="search" onSubmit={(e) => e.preventDefault()} className="relative mt-4">
        <label htmlFor={searchId} className="sr-only">
          {t("ค้นหาคำตอบ")}
        </label>
        <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-gold-400" aria-hidden />
        <input
          id={searchId}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("พิมพ์ปัญหา เช่น ถอนไม่ได้ ลืมรหัส")}
          autoComplete="off"
          enterKeyHint="search"
          className="h-13 w-full rounded-2xl border border-velvet-700 bg-velvet-950 pr-4 pl-12 text-[1rem] text-cream placeholder:text-dust focus-visible:border-gold-500 focus-visible:outline-none"
        />
      </form>
      <nav aria-label={t("คำถามยอดฮิต")} className="mt-3">
        <ul className="flex flex-wrap gap-2">
          {HOT_QUESTIONS.map((q) => (
            <li key={q.id}>
              <a
                href={`#${q.id}`}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-gold-700 bg-velvet-950/70 py-1 pr-3.5 pl-2 text-sm font-semibold text-gold-200 transition-colors hover:border-gold-500 hover:bg-velvet-850"
              >
                <GameIcon name="fire" size={22} className="size-5.5" />
                {t(q.label)}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}

/* ---------------------------------------------------------------- Sign-up to the first game, as a level map */

type StepState = "done" | "current" | "locked";

function Quest() {
  const { t, href } = useI18n();
  const site = useSiteInfo();
  const { member } = useAppState();
  const { openAuth } = useUI();

  const funded = !!member && !!member.bank && (member.siteBalance > 0 || member.totalBets > 0);
  const played = !!member && member.totalBets > 0;
  const done = [!!member, funded, played];
  const current = done.indexOf(false);
  const state = (i: number): StepState => (done[i] ? "done" : i === current ? "current" : "locked");
  const minDeposit = site?.wallet.depositMin ?? 0;

  const steps: { icon: GameIconName; title: string; body: string; action: ReactNode }[] = [
    {
      icon: "sparkle",
      title: t("สมัครสมาชิก"),
      body: t("ใช้เบอร์มือถือกับรหัสผ่าน สมัครฟรี ไม่ถึงนาที"),
      action:
        site?.registrationOpen === false ? null : (
          <button type="button" onClick={() => openAuth("register")} className="btn btn-gold mt-3 w-full">
            {t("สมัครฟรี")}
          </button>
        ),
    },
    {
      icon: "money-bag",
      title: t("ผูกบัญชีแล้วฝากเงิน"),
      body: minDeposit > 0 ? t("ผูกบัญชีธนาคารของคุณ แล้วฝากขั้นต่ำ {amount} เครดิต ผ่าน QR หรือโอน", { amount: formatMoney(minDeposit / 100, 0) }) : t("ผูกบัญชีธนาคารของคุณ แล้วฝากผ่าน QR หรือโอน"),
      action: member ? (
        <Link href={href("/wallet#deposit")} className="btn btn-gold mt-3 w-full">
          {member.bank ? t("ไปฝากเงิน") : t("ผูกบัญชีธนาคาร")}
        </Link>
      ) : null,
    },
    {
      icon: "slot-machine",
      title: t("เลือกค่ายแล้วเข้าเล่น"),
      body: t("เลือกหมวดหรือค้นหาค่ายที่ส่วน “รวมทุกค่าย” บนหน้าแรก กดแล้วเข้าเล่นบนเว็บได้ทันที เครดิตที่ฝากเข้าให้อัตโนมัติ"),
      action: (
        <Link href={href("/#games")} className="btn btn-gold mt-3 w-full">
          {t("ไปเลือกค่าย")}
        </Link>
      ),
    },
  ];

  return (
    <section aria-labelledby="help-quest-title" className="mt-8">
      <SectionHeading id="help-quest-title" art="trophy">
        {t("เริ่มเล่นใน 3 ด่าน")}
      </SectionHeading>
      <ol className="relative mt-5 flex flex-col gap-3">
        {/* The trail between the levels */}
        <span aria-hidden className="absolute top-7 bottom-7 left-[1.4375rem] w-0.5 bg-[repeating-linear-gradient(180deg,var(--color-gold-700)_0_0.375rem,transparent_0.375rem_0.75rem)]" />
        {steps.map((s, i) => {
          const st = state(i);
          return (
            <li key={s.title} className="relative flex gap-3">
              <Level n={i + 1} icon={s.icon} state={st} />
              <div
                className={cx(
                  "min-w-0 flex-1 rounded-2xl border p-3.5 transition-colors",
                  st === "current" ? "border-gold-600 bg-velvet-850 shadow-[0_0_0_1px_var(--color-gold-700),0_0.75rem_1.5rem_-0.75rem_oklch(0.06_0.02_18/0.8)]" : "border-velvet-700 bg-velvet-900",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className={cx("text-xs font-semibold tabular-nums", st === "locked" ? "text-dust" : "text-gold-400")}>{t("ด่าน {n}", { n: i + 1 })}</p>
                  {st === "done" ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-jade/15 px-2 py-0.5 text-xs font-semibold text-jade">
                      <Check className="size-3.5" aria-hidden />
                      {t("ผ่านแล้ว")}
                    </span>
                  ) : st === "current" ? (
                    <span className="rounded-full bg-gold-500 px-2 py-0.5 text-xs font-bold text-gold-ink">{t("ด่านต่อไป")}</span>
                  ) : null}
                </div>
                <h3 className={cx("mt-0.5 font-display text-[1.0625rem] leading-snug", st === "locked" ? "text-mist" : "text-cream")}>{s.title}</h3>
                <p className="mt-0.5 text-sm leading-snug text-mist">{s.body}</p>
                {st === "current" ? s.action : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** A level on the map: cleared (gold, ticked), the next one (lit, its icon afloat), or still ahead (dim). */
function Level({ n, icon, state }: { n: number; icon: GameIconName; state: StepState }) {
  const { t } = useI18n();
  return (
    <span
      role="img"
      aria-label={state === "done" ? t("ด่าน {n} ผ่านแล้ว", { n }) : t("ด่าน {n}", { n })}
      className={cx(
        "relative z-10 grid size-12 shrink-0 place-items-center rounded-full",
        state === "done" && "bg-[linear-gradient(180deg,var(--color-gold-300),var(--color-gold-600))] shadow-[0_0.25rem_0.75rem_oklch(0.06_0.02_18/0.6)]",
        state === "current" && "bg-velvet-850 shadow-[inset_0_0_0_2px_var(--color-gold-400),0_0_1rem_oklch(0.75_0.13_80/0.35)]",
        state === "locked" && "bg-velvet-900 shadow-[inset_0_0_0_1px_var(--color-velvet-700)]",
      )}
    >
      {state === "done" ? (
        <Check className="size-6 text-gold-ink" strokeWidth={3} aria-hidden />
      ) : (
        <GameIcon name={icon} size={32} className={cx("size-8", state === "current" && "float-soft", state === "locked" && "opacity-45 grayscale")} />
      )}
    </span>
  );
}

/* ---------------------------------------------------------------- The topic bar */

function TopicBar({ categories }: { categories: readonly { id: HelpCategory; label: string; icon: GameIconName }[] }) {
  const { t } = useI18n();
  const [active, setActive] = useState<HelpCategory>(categories[0].id);
  const listRef = useRef<HTMLUListElement>(null);
  const key = categories.map((c) => c.id).join(" ");

  // The topic whose questions sit just under the sticky bars is the lit chip.
  useEffect(() => {
    const visible = new Map<string, boolean>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) visible.set(e.target.id.replace("topic-", ""), e.isIntersecting);
        const first = key.split(" ").find((id) => visible.get(id));
        if (first) setActive(first as HelpCategory);
      },
      { rootMargin: "-144px 0px -55% 0px" },
    );
    for (const id of key.split(" ")) {
      const el = document.getElementById(`topic-${id}`);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [key]);

  // Keep the lit chip in view along the bar.
  useEffect(() => {
    const list = listRef.current;
    const chip = list?.querySelector<HTMLElement>(`[data-topic="${active}"]`);
    if (list && chip) list.scrollTo({ left: chip.offsetLeft - (list.clientWidth - chip.offsetWidth) / 2 });
  }, [active]);

  return (
    <nav aria-label={t("หมวดคำถาม")} className="sticky top-16 z-(--z-sticky) -mx-4 mt-3 border-b border-velvet-800 bg-velvet-950">
      <ul ref={listRef} className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-2">
        {categories.map((c) => {
          const on = active === c.id;
          return (
            <li key={c.id} className="shrink-0">
              <a
                href={`#topic-${c.id}`}
                data-topic={c.id}
                aria-current={on ? "location" : undefined}
                onClick={() => setActive(c.id)}
                className={cx(
                  "flex min-h-11 items-center gap-1.5 rounded-full border py-1 pr-4 pl-1.5 text-sm font-semibold transition-colors",
                  on ? "border-gold-600 bg-ruby-800 text-gold-300" : "border-velvet-700 bg-velvet-900 text-mist hover:text-cream",
                )}
              >
                <GameIcon name={c.icon} size={28} className={cx("size-7", on && "float-soft")} />
                {t(c.label)}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/* ---------------------------------------------------------------- A question and its answer */

function Question({ item, open, onToggle }: { item: HelpItem; open: boolean; onToggle: (open: boolean) => void }) {
  return (
    <li id={item.id} className="scroll-mt-36">
      <details
        open={open}
        onToggle={(e) => onToggle(e.currentTarget.open)}
        className="group rounded-2xl border border-velvet-700 bg-velvet-900 transition-colors open:border-gold-700 open:bg-velvet-850"
      >
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-3 select-none [&::-webkit-details-marker]:hidden">
          <CircleHelp className="size-5 shrink-0 text-gold-400" aria-hidden />
          <span className="min-w-0 flex-1 text-[0.9875rem] leading-snug font-semibold text-cream">{item.question}</span>
          <ChevronDown className="size-5 shrink-0 text-gold-400 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
        </summary>
        <div className="px-4 pb-4 text-[0.9375rem] leading-relaxed text-mist">
          {item.blocks.map((b, i) => (
            <Block key={i} block={b} />
          ))}
          {item.actions.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {item.actions.map((a) => (
                <ActionButton key={a.label} action={a} />
              ))}
            </div>
          )}
        </div>
      </details>
    </li>
  );
}

function Block({ block: b }: { block: HelpBlock }) {
  const { t } = useI18n();
  if (b.kind === "p") return <p className="mt-2 text-pretty first:mt-0">{b.node}</p>;
  if (b.kind === "steps")
    return (
      <ol className="mt-2.5 flex flex-col gap-2">
        {b.items.map((node, i) => (
          <li key={i} className="flex gap-2.5">
            <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-velvet-950 text-xs font-bold text-gold-300 tabular-nums shadow-[inset_0_0_0_1px_var(--color-gold-700)]">
              {i + 1}
            </span>
            <span className="min-w-0 text-pretty">{node}</span>
          </li>
        ))}
      </ol>
    );
  if (b.kind === "list")
    return (
      <ul className="mt-1.5 flex flex-col gap-1">
        {b.items.map((node, i) => (
          <li key={i} className="flex gap-2.5">
            <span aria-hidden className="mt-[0.6em] size-1.5 shrink-0 rotate-45 bg-gold-500" />
            <span className="min-w-0 text-pretty">{node}</span>
          </li>
        ))}
      </ul>
    );
  if (b.kind === "example")
    return (
      <div className="mt-3 rounded-xl border border-dashed border-gold-700 bg-velvet-950 px-3.5 py-3 text-sm">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-gold-400">
          <Lightbulb className="size-4" aria-hidden />
          {t("ตัวอย่าง")}
        </p>
        <p className="mt-1 text-pretty text-cream">{b.node}</p>
      </div>
    );
  return (
    <p className={cx("mt-3 flex items-start gap-2 rounded-xl px-3.5 py-3 text-sm font-medium", b.tone === "gold" ? "bg-gold-700/20 text-gold-200" : "bg-jade/12 text-jade")}>
      {b.tone === "gold" ? <UserRound className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />}
      <span className="min-w-0 text-pretty">{b.node}</span>
    </p>
  );
}

function ActionButton({ action: a }: { action: HelpAction }) {
  const cls = cx("btn text-[0.9375rem]", a.tone === "telegram" ? "btn-telegram" : "btn-outline");
  const body = (
    <>
      <a.Icon className="size-4" aria-hidden />
      {a.label}
    </>
  );
  if ("onClick" in a)
    return (
      <button type="button" onClick={a.onClick} className={cls}>
        {body}
      </button>
    );
  if (a.external)
    return (
      <a href={a.href} target="_blank" rel="noopener noreferrer" className={cls}>
        {body}
      </a>
    );
  return (
    <Link href={a.href} className={cls}>
      {body}
    </Link>
  );
}

/* ---------------------------------------------------------------- Nothing found, and the admin */

function NothingFound() {
  const { t } = useI18n();
  return (
    <div className="mt-6 flex flex-col items-center rounded-3xl border border-velvet-700 bg-velvet-900 px-5 py-8 text-center">
      <Mascot mood="sad" size={80} className="-mt-2" />
      <p className="mt-3 font-display text-lg text-cream">{t("ยังไม่พบคำตอบที่ตรงกัน")}</p>
      <p className="mt-1 max-w-[30ch] text-sm text-mist">{t("ลองพิมพ์คำอื่น เช่น ฝาก ถอน รหัส หรือถามแอดมินได้เลย")}</p>
    </div>
  );
}

function StillStuck() {
  const { t } = useI18n();
  const contact = useSiteInfo()?.telegram ?? "";
  const chat = telegramChatUrl(contact);
  const handle = telegramHandle(contact);
  return (
    <section
      aria-labelledby="help-stuck-title"
      className="relative isolate mt-10 overflow-hidden rounded-[1.75rem] border border-gold-700 bg-velvet-900 px-5 pt-6 pb-5 text-center"
    >
      <span
        aria-hidden
        className="absolute -top-20 left-1/2 -z-10 size-72 -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,oklch(0.42_calc(0.15*var(--accent-c))_calc(var(--accent-h)_+_6)/0.7),transparent)]"
      />
      <Emoji name="speech-balloon" size={64} className="float-soft mx-auto w-16" />
      <h2 id="help-stuck-title" className="gold-type mt-2 font-display text-[1.375rem] font-bold">
        {t("ยังไม่ได้คำตอบ?")}
      </h2>
      <p className="mx-auto mt-1 max-w-[34ch] text-sm text-mist">{t("แอดมินตอบทาง Telegram ตลอด 24 ชั่วโมง แจ้งเบอร์ที่สมัคร และแนบสลิปถ้าเป็นเรื่องฝาก-ถอน")}</p>
      {chat ? (
        <a href={chat} target="_blank" rel="noopener noreferrer" className="btn btn-lg btn-telegram mt-5 w-full">
          <Send className="size-5" aria-hidden />
          {t("แชทกับแอดมินทาง Telegram")}
        </a>
      ) : null}
      {handle ? <p className="mt-2 text-xs text-dust tabular-nums">Telegram {handle}</p> : null}
    </section>
  );
}
