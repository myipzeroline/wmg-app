"use client";

import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, RotateCw, Search, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type Ref } from "react";
import { BankLogo } from "@/components/bank-logo";
import { GameIcon, type GameIconName } from "@/components/game-icon";
import { useI18n } from "@/i18n/client";
import { cx, formatMoney } from "@/lib/format";
import {
  HISTORY_FILTERS,
  HISTORY_RANGES,
  HISTORY_TAB_INFO,
  HISTORY_TABS,
  type HistoryFilter,
  type HistoryItem,
  type HistoryPage,
  type HistoryRange,
  type HistoryStatus,
  type HistoryTab,
} from "@/lib/history";
import { useReducedMotion } from "@/lib/motion";
import { useAppState } from "@/lib/store";
import { TRANSFER_GAME_NAME, TRANSFER_LOGO } from "@/lib/transfer-games";
import { onWalletTab, showWalletTab, walletAddress } from "@/lib/wallet-tabs";
import { historyAction } from "@/server/actions";
import { BANK_NAMES } from "@/server/rules/banks";
import { Credits } from "@/components/credits";

const TAB = HISTORY_TAB_INFO;

const FILTER_LABEL: Record<HistoryFilter, string> = {
  all: "ทั้งหมด",
  done: "สำเร็จ",
  pending: "รอดำเนินการ",
  failed: "ไม่สำเร็จ",
  pussy888: "Pussy888",
  kiss918: "918Kiss",
  promo: "โปรโมชั่น",
  activity: "กิจกรรมและแต้ม",
  cashback: "คืนยอดเสีย · ค่าแนะนำ",
  staff: "โดยเจ้าหน้าที่",
};

/** Short, beside the search box (the calendar in front says they are a time range). */
const RANGE_LABEL: Record<HistoryRange, string> = { 0: "ทั้งหมด", 7: "7 วัน", 30: "30 วัน", 90: "90 วัน" };

type Kind = { label: string; icon: GameIconName };

/**
 * What each entry is, and its painted piece (a withdrawal shows its bank's logo, a game move the game's).
 * `minus`: what the entry is when it took credit or points away (staff deducting) instead of adding them.
 */
const KIND: Record<string, Kind & { minus?: Kind }> = {
  deposit: { label: "ฝากเงิน", icon: "wallet" },
  withdraw: { label: "ถอนเงิน", icon: "money-bag" },
  bonus: { label: "โบนัสโปรโมชั่น", icon: "gift" },
  voucher: { label: "คูปอง", icon: "sparkle" },
  level_bonus: { label: "โบนัสเลื่อนระดับ VIP", icon: "crown" },
  game: { label: "รางวัลกิจกรรม", icon: "trophy" },
  adjust: { label: "เจ้าหน้าที่เติมเครดิต", icon: "wallet", minus: { label: "เจ้าหน้าที่หักเครดิต", icon: "money-bag" } },
  cashback_earn: { label: "คืนยอดเสีย", icon: "coin" },
  cashback_claim: { label: "รับยอดเงินคืน", icon: "coin" },
  aff_earn: { label: "ค่าแนะนำเพื่อน", icon: "handshake" },
  aff_transfer: { label: "รับค่าแนะนำเพื่อน", icon: "handshake" },
  wheel: { label: "หมุนกงล้อนำโชค", icon: "wheel" },
  checkin: { label: "เช็คอินรายวัน", icon: "calendar" },
  mission: { label: "ภารกิจรายวัน", icon: "fire" },
  redeem: { label: "แลกแต้มเป็นเครดิต", icon: "gift" },
  points_deposit: { label: "แต้มจากยอดฝาก", icon: "coin" },
  // Points a credit top-up by staff earned, from before the two shared a reference (they show as one entry since).
  points_topup: { label: "แต้มจากการเติมเครดิต", icon: "coin" },
  points_adjust: { label: "เจ้าหน้าที่เพิ่มแต้ม", icon: "coin", minus: { label: "เจ้าหน้าที่หักแต้ม", icon: "coin" } },
};

const TONE: Record<HistoryStatus, string> = {
  done: "bg-jade/15 text-jade",
  pending: "bg-gold-400/15 text-gold-300",
  failed: "bg-coral/15 text-coral",
  expired: "bg-velvet-800 text-mist",
  returned: "bg-velvet-800 text-mist",
};

/** The status in the words of each history. */
function statusLabel(tab: HistoryTab, status: HistoryStatus) {
  if (status === "done") return tab === "withdraw" ? "โอนแล้ว" : "สำเร็จ";
  if (status === "pending") return tab === "deposit" ? "รอตรวจ" : tab === "withdraw" ? "รอโอน" : "กำลังดำเนินการ";
  if (status === "failed") return tab === "game" ? "ไม่สำเร็จ" : "ไม่อนุมัติ";
  if (status === "expired") return "หมดเวลา";
  return "คืนเงินแล้ว";
}

const creditsOf = (t: (key: string, vars?: Record<string, string | number>) => string) => (satang: number) =>
  t("{amount} เครดิต", { amount: formatMoney(Math.abs(satang) / 100) });

type Loaded = { key: string; page: HistoryPage } | { key: string; failed: true };

/**
 * The wallet page's history (#history): deposits, withdrawals, money moved to and from Pussy888 and 918Kiss,
 * and promotions and activities, each its own list. A list reads a page at a time, newest first, narrowed by a
 * filter, a time range and a search for a reference or an amount; an entry opens to its details (its reference
 * to copy, how it was paid, the reason it was refused). Which list is open follows the address
 * (/wallet#history:game), so other screens can link straight to one.
 */
export function HistoryPanel({ active }: { active: boolean }) {
  const { member } = useAppState();
  const reduced = useReducedMotion();
  const listRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<HistoryTab>(() => (typeof window === "undefined" ? null : walletAddress(window.location.hash).history) ?? "deposit");
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [range, setRange] = useState<HistoryRange>(0);
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  // A deposit, withdrawal, move or reward changes the member's balances: the open page is read again.
  const pulse = member ? `${member.siteBalance}:${member.pendingDeposit?.status ?? ""}:${member.withdrawalsPending}:${member.cashback}:${member.affiliate}:${member.points}` : "";
  const key = [tab, filter, range, search, page, pulse, retry].join("|");

  useEffect(() => {
    if (!active) return;
    let alive = true;
    historyAction({ tab, filter, range, search, page }).then(
      (r) => alive && setLoaded(r.ok ? { key, page: r.data } : { key, failed: true }),
      () => alive && setLoaded({ key, failed: true }),
    );
    return () => {
      alive = false;
    };
  }, [active, key, tab, filter, range, search, page]);

  // The search waits for a pause in typing.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [typed]);

  // Links from other screens name a history: the account sheet's (an event) and Back/Forward (the address).
  useEffect(() => {
    const open = (next: HistoryTab) => {
      setTab(next);
      setFilter("all");
      setPage(1);
    };
    const off = onWalletTab((_, history) => history && open(history));
    const onHash = () => {
      const next = walletAddress(window.location.hash).history;
      if (next) open(next);
    };
    window.addEventListener("hashchange", onHash);
    return () => {
      off();
      window.removeEventListener("hashchange", onHash);
    };
  }, []);

  // While this tab is open the address names the list, so a refresh or a shared link opens the same one.
  useEffect(() => {
    if (!active) return;
    const url = new URL(window.location.href);
    url.hash = `history:${tab}`;
    window.history.replaceState(null, "", url);
  }, [active, tab]);

  function choose(next: HistoryTab) {
    setTab(next);
    setFilter("all");
    setPage(1);
  }

  function go(next: number) {
    setPage(next);
    listRef.current?.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
  }

  function clear() {
    setFilter("all");
    setRange(0);
    setTyped("");
    setSearch("");
    setPage(1);
  }

  const result = loaded && "page" in loaded ? loaded.page : null;
  const waiting = loaded?.key !== key;

  return (
    <HistoryView
      tab={tab}
      filter={filter}
      range={range}
      typed={typed}
      page={page}
      result={result}
      waiting={waiting}
      failed={!waiting && loaded !== null && "failed" in loaded}
      narrowed={filter !== "all" || range !== 0 || search !== ""}
      listRef={listRef}
      onTab={choose}
      onFilter={(next) => {
        setFilter(next);
        setPage(1);
      }}
      onRange={(next) => {
        setRange(next);
        setPage(1);
      }}
      onType={setTyped}
      onClear={clear}
      onRetry={() => setRetry((n) => n + 1)}
      onPage={go}
    />
  );
}

export type HistoryViewProps = {
  tab: HistoryTab;
  filter: HistoryFilter;
  range: HistoryRange;
  /** the search box's text (the list follows it after a pause) */
  typed: string;
  page: number;
  /** the page shown: the last one read, dimmed while the next is on its way (`waiting`) */
  result: HistoryPage | null;
  waiting: boolean;
  failed: boolean;
  /** a filter, range or search is narrowing the list (an empty list then offers to clear them) */
  narrowed: boolean;
  listRef?: Ref<HTMLDivElement>;
  onTab: (next: HistoryTab) => void;
  onFilter: (next: HistoryFilter) => void;
  onRange: (next: HistoryRange) => void;
  onType: (text: string) => void;
  onClear: () => void;
  onRetry: () => void;
  onPage: (next: number) => void;
};

/** The history as drawn: the four lists, search, time range, filters, the entries and the pages. */
export function HistoryView({ tab, filter, range, typed, page, result, waiting, failed, narrowed, listRef, onTab, onFilter, onRange, onType, onClear, onRetry, onPage }: HistoryViewProps) {
  const { t, href, locale } = useI18n();
  const titleId = useId();
  const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <h2 id={titleId} className="sr-only">
        {t("ประวัติ")}
      </h2>

      <div role="group" aria-label={t("เลือกประวัติ")} className="grid grid-cols-4 gap-1.5">
        {HISTORY_TABS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => onTab(id)}
            className="game-tab flex min-h-[4.5rem] flex-col items-center justify-center gap-1 rounded-2xl bg-velvet-900 px-1 text-[0.75rem] leading-tight font-semibold"
          >
            <GameIcon name={TAB[id].icon} size={32} className="size-8" />
            <span className="text-balance">{t(TAB[id].label)}</span>
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">{t("ค้นหาในประวัติ")}</span>
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-dust" aria-hidden />
          <input
            type="search"
            enterKeyHint="search"
            value={typed}
            maxLength={40}
            onChange={(e) => onType(e.target.value)}
            placeholder={t("เลขที่รายการ หรือยอดเงิน")}
            className={cx(
              "h-11 w-full rounded-xl border border-velvet-700 bg-velvet-950 pl-10 text-[0.875rem] text-cream placeholder:text-dust focus-visible:border-gold-500 focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden",
              typed ? "pr-10" : "pr-3",
            )}
          />
          {typed ? (
            <button type="button" onClick={() => onType("")} aria-label={t("ล้างการค้นหา")} className="absolute top-1/2 right-1 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-mist hover:text-cream">
              <X className="size-4" aria-hidden />
            </button>
          ) : null}
        </label>
        <label className="relative shrink-0">
          <span className="sr-only">{t("ช่วงเวลา")}</span>
          <CalendarDays className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-dust" aria-hidden />
          <select
            value={range}
            onChange={(e) => onRange(Number(e.target.value) as HistoryRange)}
            className="h-11 rounded-xl border border-velvet-700 bg-velvet-950 pr-2 pl-9 text-sm text-cream focus-visible:border-gold-500 focus-visible:outline-none"
          >
            {HISTORY_RANGES.map((r) => (
              <option key={r} value={r}>
                {t(RANGE_LABEL[r])}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div role="group" aria-label={t("กรองรายการ")} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {HISTORY_FILTERS[tab].map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => onFilter(f)}
            className={cx(
              "min-h-9 shrink-0 rounded-full border px-3.5 text-sm font-semibold whitespace-nowrap transition-colors",
              filter === f ? "border-gold-400 bg-gold-400 text-gold-ink" : "border-velvet-700 bg-velvet-950/70 text-mist hover:text-cream",
            )}
          >
            {t(FILTER_LABEL[f])}
          </button>
        ))}
      </div>

      <div ref={listRef} className="scroll-mt-36 overflow-hidden rounded-3xl border border-velvet-700 bg-velvet-900">
        <p aria-live="polite" className="border-b border-velvet-800 px-4 py-2.5 text-xs text-mist tabular-nums">
          {result && !failed ? t("{n} รายการ", { n: result.total.toLocaleString("en-US") }) : waiting ? t("กำลังโหลด…") : " "}
        </p>

        {failed ? (
          <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
            <p className="text-sm text-mist">{t("โหลดประวัติไม่สำเร็จ")}</p>
            <button type="button" onClick={onRetry} className="btn btn-outline min-h-10 px-4 text-sm">
              <RotateCw className="size-4" aria-hidden />
              {t("ลองอีกครั้ง")}
            </button>
          </div>
        ) : result === null ? (
          <ul aria-busy="true" className="divide-y divide-velvet-800">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex items-center gap-3 px-4 py-3">
                <span className="size-10 shrink-0 rounded-full bg-velvet-800" />
                <span className="h-3 flex-1 rounded bg-velvet-800" />
              </li>
            ))}
          </ul>
        ) : result.items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
            <GameIcon name={TAB[tab].icon} size={56} className="size-14 opacity-80" />
            <p className="text-sm text-mist">{narrowed ? t("ไม่พบรายการที่ตรงกับที่เลือก") : t(TAB[tab].empty)}</p>
            {narrowed ? (
              <button type="button" onClick={onClear} className="btn btn-outline min-h-10 px-4 text-sm">
                {t("ล้างตัวกรอง")}
              </button>
            ) : tab === "deposit" || tab === "withdraw" ? (
              <button type="button" onClick={() => showWalletTab(tab)} className="btn btn-outline min-h-10 px-4 text-sm">
                {tab === "deposit" ? t("ไปฝากเงิน") : t("ไปถอนเงิน")}
              </button>
            ) : tab === "reward" ? (
              <Link href={href("/#activities")} className="btn btn-outline min-h-10 px-4 text-sm">
                {t("ไปที่ศูนย์กิจกรรม")}
              </Link>
            ) : null}
          </div>
        ) : (
          <ul aria-busy={waiting} className={cx("divide-y divide-velvet-800 transition-opacity", waiting && "opacity-60")}>
            {result.items.map((item) => (
              <Entry key={item.id} tab={tab} item={item} when={date.format(item.at)} doneWhen={item.doneAt ? date.format(item.doneAt) : null} />
            ))}
          </ul>
        )}
      </div>

      {result && result.pages > 1 && !failed ? (
        <nav aria-label={t("เปลี่ยนหน้า")} className="flex items-center justify-between gap-2">
          <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className="btn btn-outline min-h-11 px-3 text-sm disabled:opacity-40">
            <ChevronLeft className="size-4" aria-hidden />
            {t("ก่อนหน้า")}
          </button>
          <span className="text-sm text-mist tabular-nums">{t("หน้า {page} จาก {pages}", { page, pages: result.pages })}</span>
          <button type="button" disabled={page >= result.pages} onClick={() => onPage(page + 1)} className="btn btn-outline min-h-11 px-3 text-sm disabled:opacity-40">
            {t("ถัดไป")}
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </nav>
      ) : null}
    </section>
  );
}

/** One entry: what it was, when, its status and amount; it opens to its details. */
function Entry({ tab, item, when, doneWhen }: { tab: HistoryTab; item: HistoryItem; when: string; doneWhen: string | null }) {
  const { t } = useI18n();
  const baht = creditsOf(t);
  const listed = KIND[item.kind];
  const kind = listed?.minus && (item.money || item.points) < 0 ? listed.minus : listed;
  const game = item.game ? TRANSFER_GAME_NAME[item.game] : null;
  const title =
    item.kind === "game_in" || item.kind === "game_out"
      ? t(item.kind === "game_in" ? "โยกเงินเข้า {game}" : "โยกเงินออกจาก {game}", { game: game ?? "" })
      : t(kind?.label ?? item.kind);
  const lost = item.status === "failed" || item.status === "expired" || item.status === "returned";
  const facts: { label: string; value: string }[] = [];
  if (item.method) facts.push({ label: t("ช่องทาง"), value: item.method === "gateway" ? t("สแกน QR") : t("โอนผ่านธนาคาร") });
  if (item.bonus > 0) facts.push({ label: t("โบนัส"), value: `+${baht(item.bonus)}` });
  if (item.bank) facts.push({ label: t("เข้าบัญชี"), value: `${BANK_NAMES[item.bank.code] ? t(BANK_NAMES[item.bank.code]) : item.bank.code.toUpperCase()} ···${item.bank.last}` });
  if (item.kind === "game_in" || item.kind === "game_out") facts.push({ label: t("ทำรายการโดย"), value: item.byStaff ? t("เจ้าหน้าที่ทำให้") : t("คุณ") });
  // Credit and points staff added or took from the back office; credit added goes to the main wallet, or waits as
  // held credit while the member is under a condition.
  if (tab === "reward" && item.byStaff) facts.push({ label: t("ทำรายการโดย"), value: t("เจ้าหน้าที่") });
  if (item.kind === "adjust" && item.money > 0) facts.push({ label: t("เข้ากระเป๋า"), value: item.held ? t("เครดิตรอเติม (กดเติมได้ที่หน้าแรก)") : t("กระเป๋าหลัก") });
  if (item.status === "returned") facts.push({ label: t("ผล"), value: t("โยกไม่สำเร็จ คืนเงินเข้ากระเป๋าหลักแล้ว") });
  if (item.kind === "withdraw" && item.status === "failed") facts.push({ label: t("ผล"), value: t("คืนเงินเข้ากระเป๋าหลักแล้ว") });
  if (item.kind === "withdraw" && item.cut > 0) facts.push({ label: t("ตัดยอดเกินอั้นถอน"), value: baht(item.cut) });
  if (item.kind === "cashback_earn") facts.push({ label: t("เข้ากระเป๋า"), value: t("เงินคืน (กดรับได้ที่แท็บรางวัล)") });
  if (item.kind === "aff_earn") facts.push({ label: t("เข้ากระเป๋า"), value: t("ค่าแนะนำ (กดรับได้ที่แท็บรางวัล)") });
  if (doneWhen && item.status !== "pending") facts.push({ label: item.kind === "withdraw" && item.status === "done" ? t("โอนเมื่อ") : t("เสร็จเมื่อ"), value: doneWhen });
  if (item.note) facts.push({ label: item.status === "failed" ? t("เหตุผล") : t("รายละเอียด"), value: t(item.note, item.noteVars) });

  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 transition-colors hover:bg-velvet-850 [&::-webkit-details-marker]:hidden">
          <EntryIcon item={item} fallback={kind?.icon ?? "sparkle"} />
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 block text-[0.9375rem] leading-snug font-medium text-cream">{title}</span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-dust tabular-nums">
              <time dateTime={new Date(item.at).toISOString()}>{when}</time>
              {tab !== "reward" ? <span className={cx("rounded-full px-2 py-px text-[0.6875rem] font-semibold", TONE[item.status])}>{t(statusLabel(tab, item.status))}</span> : null}
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-0.5 text-right font-semibold tabular-nums">
            {item.money !== 0 ? (
              <Credits
                text={`${item.money > 0 ? "+" : "-"}${formatMoney(Math.abs(item.money) / 100)}`}
                className={cx(item.money > 0 ? "text-jade" : "text-cream", lost && "line-through opacity-60")}
              />
            ) : null}
            {item.points !== 0 ? (
              <span className="text-xs text-gold-300">{t(item.points > 0 ? "+{n} แต้ม" : "-{n} แต้ม", { n: Math.abs(item.points).toLocaleString("en-US") })}</span>
            ) : null}
          </span>
          <ChevronDown className="size-4 shrink-0 text-dust transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <dl className="mx-4 mb-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 rounded-xl bg-velvet-950 px-3 py-2.5 text-[0.8125rem]">
          {facts.map((f) => (
            <div key={f.label} className="contents">
              <dt className="text-dust">{f.label}</dt>
              <dd className="min-w-0 text-cream">{f.value}</dd>
            </div>
          ))}
          {item.ref ? (
            <div className="contents">
              <dt className="text-dust">{t("เลขที่รายการ")}</dt>
              <dd className="min-w-0">
                <CopyRef value={item.ref} />
              </dd>
            </div>
          ) : null}
          {facts.length === 0 && !item.ref ? <dd className="col-span-2 text-dust">{t("ไม่มีรายละเอียดเพิ่มเติม")}</dd> : null}
        </dl>
      </details>
    </li>
  );
}

/** A withdrawal shows the bank it went to, a game move the game's logo, the rest their painted piece. */
function EntryIcon({ item, fallback }: { item: HistoryItem; fallback: GameIconName }) {
  if (item.bank && BANK_NAMES[item.bank.code]) {
    return (
      <span className="grid size-10 shrink-0 place-items-center">
        <BankLogo code={item.bank.code} size={36} className="rounded-full" />
      </span>
    );
  }
  if (item.game) {
    const logo = TRANSFER_LOGO[item.game];
    return (
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-velvet-950 p-1">
        <Image src={logo.src} alt="" width={logo.width} height={logo.height} sizes="2.5rem" className="max-h-7 w-auto object-contain" />
      </span>
    );
  }
  return <GameIcon name={fallback} size={40} className="size-10 shrink-0" />;
}

/** The reference, in full (staff find an entry by any part of it), with a button that copies it. */
function CopyRef({ value }: { value: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <span className="flex items-start gap-2">
      <span className="min-w-0 font-mono text-[0.75rem] break-all text-cream">{value}</span>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard.writeText(value).then(() => setCopied(true));
        }}
        aria-label={copied ? t("คัดลอกแล้ว") : t("คัดลอกเลขที่รายการ")}
        className="-mt-1.5 -mr-1.5 grid size-8 shrink-0 place-items-center rounded-lg text-gold-300 hover:bg-velvet-850"
      >
        {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      </button>
    </span>
  );
}
