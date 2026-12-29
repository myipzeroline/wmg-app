"use client";

import { CREDITS_PER_DOLLAR, WITHDRAW_STEP, centsOfDollarText, centsOfUnits, formatCredits, formatDollars, unitsOfCents, withdrawableUnits, withdrawLeast, withdrawUnderCap } from "@/lib/credits";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Ban,
  Cake,
  Check,
  Clock3,
  Coins,
  Copy,
  Flame,
  Gift,
  History,
  ImageUp,
  KeyRound,
  Landmark,
  LoaderCircle,
  LockKeyhole,
  QrCode,
  ShieldCheck,
  Ticket,
  TriangleAlert,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { unstable_isUnrecognizedActionError } from "next/navigation";
import { Fragment, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { popup, type PopupInput } from "@/lib/popup";
import { useI18n } from "@/i18n/client";
import { depositMost, exactDeposit, promoAmountProblem, promoBlock, promoSoon } from "@/lib/promo-offer";
import { PushNudge } from "../push-setting";
import { accountDigits, cx, formatAccountNo, formatCountdown, formatMoney } from "@/lib/format";
import { useTier } from "@/lib/levels";
import { useSiteInfo } from "@/lib/site-info";
import { refreshMember, sessionEnded, setMember, totalBalance, useAppState, type Member } from "@/lib/store";
import { useClockSeconds } from "@/lib/time";
import { TRANSFER_GAME_NAME } from "@/lib/transfer-games";
import { useUI } from "@/lib/ui";
import { WALLET_TABS, onWalletTab, showWalletTab, walletAddress, type WalletTab } from "@/lib/wallet-tabs";
import type { HistoryTab } from "@/lib/history";
import { HistoryPanel } from "./history-panel";
import {
  cancelDepositAction,
  changePasswordAction,
  claimAction,
  confirmDepositAction,
  createDepositAction,
  createGatewayDepositAction,
  depositStatusAction,
  setBankAction,
  setBirthdayAction,
  transferBalancesAction,
  uploadSlipAction,
  voucherAction,
  withdrawAllAction,
  type Result,
  type TransferBalance,
} from "@/server/actions";
import type { Promotion } from "@/server/public";
import { BANKS, BANK_NAMES, BANK_SHORT } from "@/server/rules/banks";
import { BankLogo } from "@/components/bank-logo";
import { ArtImage } from "@/lib/theme-art-context";
import { Credits } from "@/components/credits";

const baht = (satang: number, decimals: 0 | 2 = 2) => formatMoney(satang / 100, decimals);
/** Stored units as plain dollars, "12.50", for the forms' limits. */
const usd = (units: number) => (centsOfUnits(units) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** What a typed dollar amount makes in stored units (null unless whole cents). */
const unitsTyped = (text: string) => {
  const cents = centsOfDollarText(text);
  return cents === null ? null : unitsOfCents(cents);
};
/** Dollars as a member types them: digits and one point, two decimals at most. */
const dollarInput = (text: string) => {
  const [whole = "", ...rest] = text.replace(/[^\d.]/g, "").split(".");
  return rest.length ? `${whole.slice(0, 7)}.${rest.join("").slice(0, 2)}` : whole.slice(0, 7);
};

/**
 * Run an action and take the member state it returns. A refusal pops up (signed out: why, with the way
 * back in); success is a toast, or a popup when `notice` makes one (news the member must not miss).
 */
function useRun() {
  const { t } = useI18n();
  const [busy, setBusy] = useState<string | null>(null);
  async function run<T>(
    key: string,
    action: () => Promise<Result<T>>,
    onDone?: (r: Extract<Result<T>, { ok: true }>) => void,
    notice?: (r: Extract<Result<T>, { ok: true }>) => PopupInput,
  ) {
    setBusy(key);
    try {
      const r = await action();
      if (!r.ok) {
        if (r.login) {
          // Signed out elsewhere or expired: a popup says why, with the way back in.
          void sessionEnded();
        } else {
          popup.error({ title: t("ทำรายการไม่สำเร็จ"), message: t(r.message, r.vars) });
          // The server may have moved on (a deposit expired, staff already reviewed it): show what it has now.
          void refreshMember();
        }
        return;
      }
      if (r.member !== undefined) setMember(r.member);
      const ok = r as Extract<Result<T>, { ok: true }>;
      if (notice) popup.show(notice(ok));
      else if (r.message) toast.success(t(r.message, r.vars));
      onDone?.(ok);
    } catch (error) {
      if (unstable_isUnrecognizedActionError(error)) {
        popup.error({ title: t("เว็บมีการอัปเดต"), message: t("กำลังโหลดหน้าใหม่ แล้วลองอีกครั้ง") });
        setTimeout(() => window.location.reload(), 1500);
      } else toast.error(t("เชื่อมต่อไม่สำเร็จ ลองใหม่อีกครั้ง"));
    } finally {
      setBusy(null);
    }
  }
  return { busy, run };
}

function Card({ id, icon, title, children, className }: { id?: string; icon: ReactNode; title: string; children: ReactNode; className?: string }) {
  const headingId = useId();
  return (
    <section id={id} aria-labelledby={headingId} className={cx("scroll-mt-20 rounded-3xl border border-velvet-700 bg-velvet-900 p-4", className)}>
      <h2 id={headingId} className="flex items-center gap-2 font-display text-lg font-semibold text-cream">
        <span className="text-gold-400">{icon}</span>
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** A tab's content on the velvet board; the tab itself names it. */
function Panel({ children }: { children: ReactNode }) {
  return <div className="rounded-3xl border border-velvet-700 bg-velvet-900 p-4">{children}</div>;
}

const TAB_INFO: Record<WalletTab, { label: string; Icon: LucideIcon }> = {
  deposit: { label: "ฝากเงิน", Icon: ArrowDownToLine },
  withdraw: { label: "ถอนเงิน", Icon: ArrowUpFromLine },
  rewards: { label: "รางวัล", Icon: Gift },
  history: { label: "ประวัติ", Icon: History },
  account: { label: "บัญชี", Icon: UserRound },
};

/** The tab the address asks for (/wallet#withdraw), else Deposit. */
function tabFromAddress(): WalletTab {
  return walletAddress(window.location.hash).tab ?? "deposit";
}

/** Header height (h-16): the tabs stick right under it. */
const HEADER_PX = 64;

/**
 * From deep in a long tab, scroll back so the tabs sit under the header and the new tab starts at its
 * top. `anchor` marks where the tabs rest before they stick (the sticky bar itself always reads 64).
 */
function raiseTabs(anchor: HTMLElement | null) {
  if (anchor && anchor.getBoundingClientRect().top < HEADER_PX) anchor.scrollIntoView({ block: "start" });
}

/**
 * Deposit, withdraw, rewards, history and the member's account, one tab at a time under a short balance,
 * so nothing needs scrolling past. The tabs stay under the header while a long one scrolls.
 */
export function WalletScreen({ promotions }: { promotions: Promotion[] }) {
  const { member, loaded } = useAppState();
  const { openAuth } = useUI();
  const { t } = useI18n();
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const anchorRef = useRef<HTMLDivElement>(null);
  // The tabs are drawn only in the browser (once the member loads), so the address can choose one.
  const [tab, setTab] = useState<WalletTab>(() => (typeof window === "undefined" ? "deposit" : tabFromAddress()));

  function select(next: WalletTab) {
    setTab(next);
    raiseTabs(anchorRef.current);
    // Keep the address in step without a new history entry, so a refresh or a shared link opens the same tab.
    const url = new URL(window.location.href);
    url.hash = next === "deposit" ? "" : next;
    window.history.replaceState(null, "", url);
  }

  // The account sheet's Deposit / Withdraw while this page is open, and hash changes from Back/Forward.
  useEffect(() => {
    const off = onWalletTab((next) => {
      setTab(next);
      raiseTabs(anchorRef.current);
    });
    const onHash = () => setTab(tabFromAddress());
    window.addEventListener("hashchange", onHash);
    return () => {
      off();
      window.removeEventListener("hashchange", onHash);
    };
  }, []);

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = WALLET_TABS.length;
    const next =
      event.key === "ArrowRight"
        ? (index + 1) % count
        : event.key === "ArrowLeft"
          ? (index - 1 + count) % count
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? count - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    select(WALLET_TABS[next]);
    tabRefs.current[next]?.focus();
  }

  if (!loaded) {
    return (
      <div className="flex flex-col gap-4 px-4 pt-4" aria-busy="true">
        <div className="h-40 rounded-3xl bg-velvet-900" />
        <div className="h-56 rounded-3xl bg-velvet-900" />
      </div>
    );
  }

  if (!member) {
    return (
      <div className="px-4 pt-10 text-center">
        <ArtImage name="wallet" sizes="6rem" preload draggable={false} className="mx-auto h-auto w-24 drop-shadow-[0_0.75rem_1rem_oklch(0.06_0.02_18/0.6)]" />
        <h1 className="mt-4 font-display text-2xl font-semibold text-cream">{t("ฝาก-ถอน")}</h1>
        <p className="mt-2 text-mist">{t("เข้าสู่ระบบเพื่อฝาก ถอน และเข้าเล่น")}</p>
        <div className="mx-auto mt-6 grid max-w-xs grid-cols-2 gap-3">
          <button type="button" onClick={() => openAuth("register")} className="btn btn-lg btn-ruby gloss">
            {t("สมัครสมาชิก")}
          </button>
          <button type="button" onClick={() => openAuth("login")} className="btn btn-lg btn-outline">
            {t("เข้าสู่ระบบ")}
          </button>
        </div>
      </div>
    );
  }

  // A dot on a tab that is waiting on the member, spelled out for screen readers.
  const waiting: Partial<Record<WalletTab, string>> = {};
  if (member.pendingDeposit) waiting.deposit = t("มีรายการฝากค้างอยู่");
  if (member.withdrawalsPending > 0) waiting.withdraw = t("มีรายการถอนรอโอน");
  if (member.cashback >= 100 || member.affiliate >= 100) waiting.rewards = t("มีรางวัลให้รับ");

  const panel = (id: WalletTab, content: ReactNode) => (
    // No display classes here: they would override the hidden attribute.
    <div role="tabpanel" id={`${baseId}-panel-${id}`} aria-labelledby={`${baseId}-tab-${id}`} hidden={tab !== id}>
      {content}
    </div>
  );

  return (
    <div className="flex flex-col gap-4 px-4 pt-4 pb-6">
      <h1 className="sr-only">{t("ฝาก-ถอน")}</h1>
      <BalanceCard member={member} />

      {/* Where the tabs rest before they stick; -mb-4 cancels the column gap it would add */}
      <div ref={anchorRef} aria-hidden className="-mb-4 scroll-mt-16" />
      <div className="sticky top-16 z-(--z-sticky) -mx-4 bg-velvet-950 px-4 py-2">
        <div role="tablist" aria-label={t("เมนูฝาก-ถอน")} className="grid grid-cols-5 gap-1 rounded-2xl border border-velvet-700 bg-velvet-900 p-1">
          {WALLET_TABS.map((id, i) => {
            const { label, Icon } = TAB_INFO[id];
            const selected = tab === id;
            return (
              <button
                key={id}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`${baseId}-tab-${id}`}
                aria-selected={selected}
                aria-controls={`${baseId}-panel-${id}`}
                tabIndex={selected ? 0 : -1}
                onKeyDown={(event) => onTabKeyDown(event, i)}
                onClick={() => select(id)}
                className="game-tab relative flex min-h-[3.75rem] flex-col items-center justify-center gap-1 rounded-xl px-0.5 text-[0.75rem] leading-tight font-semibold"
              >
                <Icon className="size-5" aria-hidden />
                <span className="text-balance">{t(label)}</span>
                {waiting[id] ? (
                  <>
                    <span className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-gold-400 shadow-[0_0_0_2px_var(--color-velvet-900)]" aria-hidden />
                    <span className="sr-only">{waiting[id]}</span>
                  </>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {panel(
        "deposit",
        <>
          <DepositCard member={member} promotions={promotions} />
          <HistoryLink to="deposit" label="ดูประวัติการฝาก" />
        </>,
      )}
      {panel(
        "withdraw",
        <>
          <WithdrawCard member={member} active={tab === "withdraw"} />
          <HistoryLink to="withdraw" label="ดูประวัติการถอน" />
        </>,
      )}
      {panel(
        "rewards",
        <>
          <RewardsCard member={member} />
          <HistoryLink to="reward" label="ดูประวัติโปรและกิจกรรม" />
        </>,
      )}
      {panel("history", <HistoryPanel active={tab === "history"} />)}
      {panel(
        "account",
        <div className="flex flex-col gap-4">
          <BirthdayCard member={member} />
          <PasswordCard mustChange={member.mustChangePassword} />
        </div>,
      )}
    </div>
  );
}

/** Under a tab's card: its own list in the history tab. */
function HistoryLink({ to, label }: { to: HistoryTab; label: string }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={() => showWalletTab("history", to)}
      className="mx-auto mt-3 flex min-h-11 items-center gap-1.5 text-sm font-semibold text-gold-300 underline decoration-gold-600 underline-offset-4 hover:text-gold-200"
    >
      <History className="size-4" aria-hidden />
      {t(label)}
    </button>
  );
}

/* ---------------------------------------------------------------- balance */

function BalanceCard({ member }: { member: Member }) {
  const { t } = useI18n();
  return (
    <section aria-label={t("ยอดเงิน")} className="rounded-3xl border border-gold-700 bg-[linear-gradient(160deg,var(--color-ruby-800),var(--color-velvet-900))] p-4">
      <p className="text-sm text-mist">{t("ยอดเงินคงเหลือ")}</p>
      <p className="mt-1 text-[2rem] leading-none font-semibold text-cream">
        <Credits text={baht(totalBalance(member))} />
      </p>
      {/* Points, cashback and referral earnings live on the Rewards tab; the turnover still owed, on Withdraw */}
    </section>
  );
}

/* ---------------------------------------------------------------- deposit */

const QUICK = [100, 300, 500, 1000];

type Method = "gateway" | "bank";

/**
 * Deposit: through the payment gateway (QR, credited automatically) or by bank transfer with a slip
 * that staff check. With both on offer the member picks; the amount and promotion carry across.
 */
function DepositCard({ member, promotions }: { member: Member; promotions: Promotion[] }) {
  const { t } = useI18n();
  const site = useSiteInfo();
  const { busy, run } = useRun();
  const [amount, setAmount] = useState("");
  // Rendered only in the browser (after the member loads), so the address can choose the promotion: /wallet?promo=3#deposit
  const [{ now, wanted }] = useState(() => ({ now: Date.now(), wanted: Number(new URLSearchParams(window.location.search).get("promo")) }));
  // The credit guard (server/credit-guard): a bonus's turnover owed under its condition stops a new deposit, and credit
  // at or above its line takes no promotion. The server judges both again (with Pussy888's and 918Kiss's credit).
  const guard = member.guard;
  const turnoverHold = !!guard?.condition && member.turnoverRequired > 0;
  const credit = totalBalance(member) + member.transfer.inFlight;
  const overLine = guard?.promoLine !== null && guard?.promoLine !== undefined && credit >= guard.promoLine;
  const creditsText = (units: number) => (units / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
  // The promotions this member can take now, as the server judges them: coming back after a while, the hour
  // (happy hour), their birthday, a deposit streak (lib/comeback, lib/promo-rules)
  const why = (p: Promotion) => promoBlock(p, member, now);
  const bonusPromos = overLine ? [] : promotions.filter((p) => p.bonusPercent > 0 && why(p) === null);
  const wantedPromo = promotions.find((p) => p.id === wanted && p.bonusPercent > 0 && !bonusPromos.includes(p));
  const notYours = wantedPromo ? why(wantedPromo) : null;
  // What the member could take soon: a happy hour later today, a streak under way, a birthday to enter
  const soon = promotions.filter((p) => p.bonusPercent > 0 && p.id !== wantedPromo?.id && !bonusPromos.includes(p) && promoSoon(p, member, now)).slice(0, 3);
  const [promotionId, setPromotionId] = useState<number | null>(() => (bonusPromos.some((p) => p.id === wanted) ? wanted : null));
  // A promotion takes the deposits its rules allow (lib/promo-offer promoAmountProblem): not the one amount it takes, or
  // over its most deposit or its fixed withdrawal most, is said as the amount is typed, and the deposit isn't made with
  // it until the amount or the choice changes (under its minimum the server says so, as before). The server checks too.
  const chosen = bonusPromos.find((p) => p.id === promotionId) ?? null;
  const typed = unitsTyped(amount);
  const misfit = chosen !== null && typed !== null ? promoAmountProblem(typed, chosen) : null;
  const promoHeld = misfit !== null && misfit !== "min";
  // Came for a promotion (its button: /wallet?promo=…) with credit at or above the line: it can't be taken now, so the
  // member is asked before a deposit without it is made (the server refuses one with it).
  const lineAsk = overLine && wantedPromo !== undefined;
  const goAhead = () =>
    !lineAsk ||
    window.confirm(t("ในบัญชีของคุณยังมีเครดิตคงเหลือ {credit} เครดิต จะไม่ได้รับโบนัสหากยืนยันการทำรายการ คุณต้องการยืนยันการทำรายการหรือไม่", { credit: creditsText(credit) }));
  const options = member.depositOptions;
  const [picked, setPicked] = useState<Method>("gateway");
  const method: Method = options.gateway && (picked === "gateway" || !options.bank) ? "gateway" : "bank";
  const pending = member.pendingDeposit;
  const wallet = site?.wallet;
  const promoPicker = overLine ? (
    promotions.some((p) => p.bonusPercent > 0) ? (
      <p className="flex items-start gap-2 rounded-xl border border-velvet-700 bg-velvet-950 px-3 py-2.5 text-sm text-mist">
        <LockKeyhole className="mt-0.5 size-4 shrink-0 text-gold-400" aria-hidden />
        <span className="text-pretty">
          {t("รับโปรได้เมื่อเครดิตเหลือน้อยกว่า {line} เครดิต (ตอนนี้ {credit} เครดิต) ฝากแบบไม่รับโปรได้ตามปกติ", {
            line: creditsText(guard!.promoLine!),
            credit: creditsText(credit),
          })}
        </span>
      </p>
    ) : null
  ) : (
    <>
      {notYours && wantedPromo ? (
        <p className="rounded-xl border border-velvet-700 bg-velvet-950 px-3 py-2.5 text-sm text-mist">{t(notYours.message, { title: wantedPromo.title, ...notYours.vars })}</p>
      ) : null}
      <PromoPicker promos={bonusPromos} value={promotionId} onChange={setPromotionId} />
      {promoHeld && chosen ? (
        <p role="alert" className="text-sm text-coral text-pretty">
          {misfit === "exact"
            ? t("โปร {title} ต้องฝาก ${amount} พอดีเท่านั้น เปลี่ยนยอดฝาก หรือเลือกไม่รับโปร", { title: chosen.title, amount: usd(chosen.minDeposit) })
            : t("โปร {title} ฝากได้ไม่เกิน ${amount} ลดยอดฝาก หรือเลือกไม่รับโปร", { title: chosen.title, amount: usd(misfit === "max" ? chosen.maxDeposit : chosen.withdrawCapMax) })}
        </p>
      ) : null}
      {soon.length > 0 ? (
        <ul className="flex flex-col gap-1.5" aria-label={t("โปรที่ใกล้รับได้")}>
          {soon.map((p) => {
            const b = why(p)!;
            const Icon = p.streakDays > 0 ? Flame : p.birthday ? Cake : Clock3;
            return (
              <li key={p.id} className="flex items-start gap-2 text-xs leading-snug text-mist">
                <Icon className="mt-0.5 size-3.5 shrink-0 text-gold-400" aria-hidden />
                <span>{t(b.message, { title: p.title, ...b.vars })}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </>
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    if (promoHeld) return;
    const value = Number(amount);
    if (!Number.isInteger(value) || value <= 0) {
      toast.error(t("กรอกจำนวนเงินเป็นดอลลาร์ ทศนิยมไม่เกิน 2 ตำแหน่ง"));
      return;
    }
    if (!goAhead()) return;
    void run("create", () => createDepositAction({ amount: value, promotionId }));
  }

  if (pending) {
    return (
      <Panel>
        {pending.method === "gateway" ? <PendingQr deposit={pending} busy={busy} run={run} /> : <PendingDeposit deposit={pending} payer={member.bank} busy={busy} run={run} />}
        <PushNudge className="mt-4" />
      </Panel>
    );
  }

  if (turnoverHold) {
    return (
      <Panel>
        <p role="status" className="flex items-start gap-2 rounded-2xl border border-gold-700/60 bg-velvet-950 p-3 text-sm leading-snug text-mist">
          <LockKeyhole className="mt-0.5 size-4 shrink-0 text-gold-400" aria-hidden />
          <span className="text-pretty">
            {t("ยังมียอดเทิร์นจากโบนัสเหลืออีก {amount} เครดิต ฝากเพิ่มได้เมื่อเล่นครบ หรือเมื่อเครดิตเหลือน้อยกว่า {line} เครดิต", {
              amount: creditsText(member.turnoverRequired),
              line: creditsText(guard!.line),
            })}
          </span>
        </p>
      </Panel>
    );
  }

  return (
    <Panel>
      <div className="flex flex-col gap-4">
        {/* Under the credit guard's condition a deposit waits as held credit: said before the member pays */}
        {member.guard?.condition ? (
          <p className="flex items-start gap-2 rounded-2xl border border-gold-700/60 bg-velvet-950 p-3 text-sm leading-snug text-mist">
            <LockKeyhole className="mt-0.5 size-4 shrink-0 text-gold-400" aria-hidden />
            <span className="text-pretty">
              {t("คุณติดเงื่อนไขอยู่: ยอดฝากจะเข้า “เครดิตรอเติม” ที่หน้าแรก กดเติมได้เมื่อเครดิตเหลือน้อยกว่า {line} เครดิต", {
                line: (member.guard.line / 100).toLocaleString("en-US", { maximumFractionDigits: 2 }),
              })}
            </span>
          </p>
        ) : null}
        {options.gateway && options.bank ? <MethodPicker value={method} onChange={setPicked} qrLogo={options.gateway.logo} bankCode={options.bank.code} /> : null}
        {method === "gateway" && options.gateway ? (
          <QrDepositForm
            member={member}
            limits={options.gateway}
            amount={amount}
            setAmount={setAmount}
            promotionId={promotionId}
            promoPicker={promoPicker}
            promoHeld={promoHeld}
            confirmFirst={goAhead}
            busy={busy}
            run={run}
          />
        ) : !member.bank ? (
          <BankForm intro={t("ผูกบัญชีธนาคารของคุณก่อน ฝากได้จากบัญชีนี้เท่านั้น และใช้รับเงินถอน ชื่อบัญชีต้องตรงกับชื่อของคุณ ตั้งได้ครั้งเดียว")} />
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-3">
            <AmountField
              amount={amount}
              setAmount={setAmount}
              quick={QUICK}
              placeholder={wallet ? t("ขั้นต่ำ ${min}", { min: usd(wallet.depositMin) }) : "10"}
              error={
                wallet && typed !== null
                  ? typed < wallet.depositMin
                    ? t("ฝากขั้นต่ำ ${amount}", { amount: usd(wallet.depositMin) })
                    : typed > wallet.depositMax
                      ? t("ฝากได้สูงสุด ${amount} ต่อครั้ง", { amount: usd(wallet.depositMax) })
                      : null
                  : null
              }
            />
            {promoPicker}
            <button type="submit" disabled={busy !== null || promoHeld} className="btn btn-lg btn-gold w-full">
              {busy === "create" ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <ArrowDownToLine className="size-5" aria-hidden />}
              {t("สร้างรายการฝาก")}
            </button>
            <p className="text-xs text-dust">
              {t("ระบบจะแสดงบัญชีให้โอนและยอดที่ต้องโอน เมื่อเจ้าหน้าที่ตรวจแล้ว เครดิตจะเข้าอัตโนมัติ")}
            </p>
          </form>
        )}
      </div>
    </Panel>
  );
}

const METHODS: { id: Method; Icon: LucideIcon; label: string; hint: string }[] = [
  { id: "gateway", Icon: QrCode, label: "ฝากผ่าน QR", hint: "เงินเข้าอัตโนมัติ" },
  { id: "bank", Icon: Landmark, label: "โอนผ่านธนาคาร", hint: "แนบสลิป รอตรวจ" },
];

/** Two ways to deposit, as real radio buttons (arrow keys move between them) drawn like the wallet's tabs, each with its logo. */
function MethodPicker({ value, onChange, qrLogo, bankCode }: { value: Method; onChange: (method: Method) => void; qrLogo: string | null; bankCode: string }) {
  const { t } = useI18n();
  const name = useId();
  const mark = (id: Method, Icon: LucideIcon) =>
    id === "gateway" && qrLogo ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={qrLogo} alt="" width={24} height={24} className="size-6 shrink-0 object-contain" />
    ) : id === "bank" ? (
      <BankLogo code={bankCode} size={24} />
    ) : (
      <Icon className="size-5 shrink-0" aria-hidden />
    );
  return (
    <fieldset>
      <legend className="sr-only">{t("วิธีฝากเงิน")}</legend>
      <div className="grid grid-cols-2 gap-1 rounded-2xl border border-velvet-700 bg-velvet-950 p-1">
        {METHODS.map(({ id, Icon, label, hint }) => (
          <label key={id} className="game-tab relative flex min-h-16 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-2 text-center">
            <input type="radio" name={name} value={id} checked={value === id} onChange={() => onChange(id)} className="sr-only" />
            <span className="flex items-center gap-1.5 text-[0.9375rem] leading-tight font-semibold">
              {mark(id, Icon)}
              {t(label)}
            </span>
            <span className="text-xs leading-tight opacity-85">{t(hint)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function AmountField({
  amount,
  setAmount,
  quick,
  placeholder,
  error,
}: {
  amount: string;
  setAmount: (v: string) => void;
  quick: number[];
  placeholder: string;
  /** shown under the field while the amount breaks a rule */
  error?: string | null;
}) {
  const { t } = useI18n();
  const errorId = useId();
  const units = unitsTyped(amount);
  return (
    <>
      <label className="block">
        <span className="mb-1.5 block text-[0.9375rem] font-medium text-cream">{t("จำนวนเงิน ($)")}</span>
        <input
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(dollarInput(e.target.value))}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="field-input text-lg tabular-nums"
        />
        {error ? (
          <span id={errorId} className="mt-1.5 block text-sm text-coral">
            {error}
          </span>
        ) : units !== null ? (
          <span className="mt-1.5 block text-sm text-gold-300 tabular-nums">{t("ได้ {credits} เครดิต", { credits: formatCredits(units) })}</span>
        ) : null}
      </label>
      {quick.length > 0 ? (
        <div className="grid grid-cols-4 gap-2">
          {quick.map((q) => (
            <button key={q} type="button" onClick={() => setAmount(String(q))} className={cx("btn min-h-11 text-sm", amount === String(q) ? "btn-gold" : "btn-outline")}>
              {`$${q.toLocaleString("en-US")}`}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}


function PromoPicker({ promos, value, onChange }: { promos: Promotion[]; value: number | null; onChange: (id: number | null) => void }) {
  const { t } = useI18n();
  if (promos.length === 0) return null;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-[0.9375rem] font-medium text-cream">{t("รับโปรโมชั่น")}</legend>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-velvet-700 px-3 text-sm text-mist">
        <input type="radio" name="promo" checked={value === null} onChange={() => onChange(null)} className="size-5 accent-gold-400" />
        {t("ไม่รับโปรโมชั่น")}
      </label>
      {promos.map((p) => (
        <label key={p.id} className="flex cursor-pointer items-start gap-3 rounded-xl border border-velvet-700 px-3 py-2.5 text-sm">
          <input type="radio" name="promo" checked={value === p.id} onChange={() => onChange(p.id)} className="mt-0.5 size-5 shrink-0 accent-gold-400" />
          <span>
            <span className="block font-semibold text-cream">
              {p.title}
              {p.awayDays > 0 ? <span className="ml-2 inline-block rounded-full bg-gold-400 px-2 text-[0.6875rem] font-semibold text-gold-ink">{t("ต้อนรับกลับ")}</span> : null}
              {p.hours ? <span className="ml-2 inline-block rounded-full bg-gold-400 px-2 text-[0.6875rem] font-semibold text-gold-ink">{t("Happy hour")}</span> : null}
              {p.birthday ? <span className="ml-2 inline-block rounded-full bg-gold-400 px-2 text-[0.6875rem] font-semibold text-gold-ink">{t("วันเกิด")}</span> : null}
              {p.streakDays > 0 ? (
                <span className="ml-2 inline-block rounded-full bg-gold-400 px-2 text-[0.6875rem] font-semibold text-gold-ink">{t("ฝากครบ {n} วัน", { n: p.streakDays })}</span>
              ) : null}
              {p.firstDepositOnly ? <span className="ml-2 inline-block rounded-full bg-gold-400 px-2 text-[0.6875rem] font-semibold text-gold-ink">{t("ฝากแรก")}</span> : null}
            </span>
            <span className="block text-xs text-mist">
              {t("โบนัส {pct}%", { pct: p.bonusPercent })}
              {p.maxBonus > 0 ? ` · ${t("สูงสุด {amount} เครดิต", { amount: formatCredits(p.maxBonus) })}` : ""}
              {exactDeposit(p) !== null
                ? ` · ${t("ฝาก {amount} เครดิตพอดีเท่านั้น", { amount: formatCredits(p.minDeposit) })}`
                : p.minDeposit > 0
                  ? ` · ${t("ฝากขั้นต่ำ {amount} เครดิต", { amount: formatCredits(p.minDeposit) })}`
                  : ""}
              {p.turnoverX > 0 ? ` · ${t("ทำยอดเล่น {x} เท่าก่อนถอน", { x: p.turnoverX })}` : ""}
              {p.withdrawCapX > 0 ? ` · ${t("ถอนได้สูงสุด {x} เท่าของยอดฝาก", { x: p.withdrawCapX })}` : ""}
              {p.withdrawCapMax > 0 ? ` · ${t("ถอนได้สูงสุด {amount} เครดิต", { amount: formatCredits(p.withdrawCapMax) })}` : ""}
              {depositMost(p) > 0 && exactDeposit(p) === null ? ` · ${t("ฝากได้ไม่เกิน {amount} เครดิต", { amount: formatCredits(depositMost(p)) })}` : ""}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

const QR_QUICK = [10, 20, 50, 100]; // dollars

/** A gateway credits nothing paid against its conditions: they stand on the form, above the pay button. */
const QR_RULES: { Icon: LucideIcon; text: string }[] = [
  { Icon: Coins, text: "ชำระตามยอดที่ QR ล็อกไว้ ห้ามแก้ยอดเอง" },
  { Icon: Clock3, text: "ชำระภายใน 15 นาที ไม่ต้องแนบสลิป" },
  { Icon: Ban, text: "ห้ามโอนซ้ำ หรือใช้ QR และข้อมูลจากรายการเก่า ทุกครั้งต้องสร้างรายการใหม่" },
];

function QrRules() {
  const { t } = useI18n();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="rounded-2xl border border-velvet-700 bg-velvet-950 p-3">
      <h3 id={headingId} className="flex items-center gap-2 text-[0.9375rem] font-semibold text-cream">
        <ShieldCheck className="size-5 text-gold-400" aria-hidden />
        {t("เงื่อนไขการฝากผ่าน QR")}
      </h3>
      <ul className="mt-2 flex flex-col gap-1.5 text-sm leading-snug text-mist">
        {QR_RULES.map(({ Icon, text }) => (
          <li key={text} className="flex gap-2">
            <Icon className="mt-0.5 size-4 shrink-0 text-gold-400" aria-hidden />
            <span className="text-pretty">{t(text)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm leading-snug text-coral text-pretty">{t("ไม่ทำตามเงื่อนไข จะไม่ได้รับเครดิต และขอคืนเงินไม่ได้ทุกกรณี")}</p>
    </section>
  );
}

function QrDepositForm({
  member,
  limits,
  amount,
  setAmount,
  promotionId,
  promoPicker,
  promoHeld = false,
  confirmFirst,
  busy,
  run,
}: {
  member: Member;
  limits: { min: number; max: number; wordmark?: string | null; channels?: { bank: string }[] };
  amount: string;
  setAmount: (v: string) => void;
  promotionId: number | null;
  promoPicker: ReactNode;
  /** the chosen promotion doesn't take this amount (said under the picker): nothing is sent */
  promoHeld?: boolean;
  /** asked just before the deposit is made; false: nothing is sent (the member came for a promotion they can't take now) */
  confirmFirst?: () => boolean;
  busy: string | null;
  run: ReturnType<typeof useRun>["run"];
}) {
  const { t, locale } = useI18n();
  const channels = limits.channels ?? [];
  // The bank the money goes to (ABA or Woori); any bank's app can pay its KHQR. Shown even when it is the only one
  // (staff hid the others), so the member still sees where they pay.
  const [channel, setChannel] = useState<string | null>(channels[0]?.bank ?? null);
  const bankLabel = channels.length > 1 ? t("เลือกธนาคารที่จะโอนเข้า") : t("ธนาคารที่จะโอนเข้า");
  const min = centsOfUnits(limits.min) / 100;
  const max = centsOfUnits(limits.max) / 100;
  const units = unitsTyped(amount);
  const ready = units !== null && units >= limits.min && units <= limits.max;

  // The money must come from the member's own account: bind it first (it also receives withdrawals).
  if (!member.bank) return <BankForm intro={t("ผูกบัญชีธนาคารของคุณก่อน ใช้ทั้งโอนฝากผ่าน QR และรับเงินถอน ชื่อบัญชีต้องตรงกับชื่อของคุณ ตั้งได้ครั้งเดียว")} />;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (units === null) {
      toast.error(t("กรอกจำนวนเงินเป็นดอลลาร์ ทศนิยมไม่เกิน 2 ตำแหน่ง"));
      return;
    }
    if (promoHeld) return;
    if (confirmFirst && !confirmFirst()) return;
    void run("qr", () => createGatewayDepositAction({ amount, promotionId, lang: locale, channel }), (r) => window.location.assign(r.data.payUrl));
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      {channels.length > 0 ? (
        <div role="group" aria-label={bankLabel} className="flex flex-col gap-1.5">
          <p className="text-sm font-medium text-cream">{bankLabel}</p>
          <div className="grid grid-cols-2 gap-2">
            {channels.map((c) => (
              <button
                key={c.bank}
                type="button"
                aria-pressed={channel === c.bank}
                onClick={() => setChannel(c.bank)}
                className="game-tab flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-velvet-900 px-3 text-sm font-semibold"
              >
                <BankLogo code={c.bank.toLowerCase()} size={28} />
                {t(BANK_NAMES[c.bank.toLowerCase()] ?? c.bank)}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="flex items-center gap-3 rounded-2xl bg-velvet-950 p-3 text-sm">
        <BankLogo code={member.bank.code} size={36} />
        <div className="min-w-0">
          <p className="text-xs text-mist">{t("บัญชีรับเงินถอนของคุณ")}</p>
          <p className="truncate font-semibold text-cream">
            {t(BANK_NAMES[member.bank.code] ?? member.bank.code)} <span className="font-normal text-mist tabular-nums">{member.bank.account}</span>
          </p>
        </div>
      </div>
      <AmountField
        amount={amount}
        setAmount={setAmount}
        quick={QR_QUICK.filter((q) => q >= min && q <= max)}
        placeholder={t("ขั้นต่ำ ${min}", { min: usd(limits.min) })}
        error={
          units !== null && units < limits.min
            ? t("ฝากขั้นต่ำ ${amount}", { amount: usd(limits.min) })
            : units !== null && units > limits.max
              ? t("ฝากได้สูงสุด ${amount} ต่อครั้ง", { amount: usd(limits.max) })
              : null
        }
      />
      {promoPicker}
      <QrRules />
      <button type="submit" disabled={busy !== null || promoHeld} className="btn btn-lg btn-gold w-full">
        {busy === "qr" ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <QrCode className="size-5" aria-hidden />}
        {/* The amount on the button: one last look before paying. */}
        {ready ? t("ชำระ ${amount} ด้วย KHQR", { amount: usd(units) }) : t("ชำระเงินด้วย QR")}
      </button>
      {limits.wordmark ? (
        <p className="flex items-center justify-center gap-2 text-xs text-dust">
          {t("ชำระเงินปลอดภัยผ่าน")}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={limits.wordmark} alt="zerogatepayKH" width={110} height={26} className="h-5 w-auto" />
        </p>
      ) : null}
      <ul className="flex flex-col gap-1 text-xs text-dust">
        <li>{t("สแกน KHQR ด้วยแอปธนาคารใดก็ได้ เครดิตเข้าเองทันทีที่ชำระสำเร็จ: $1 = {rate} เครดิต", { rate: CREDITS_PER_DOLLAR })}</li>
        <li>{t("ฝากได้ครั้งละ ${min} ถึง ${max}", { min: usd(limits.min), max: usd(limits.max) })}</li>
        <li>{t("ยอดใน QR อาจน้อยกว่าที่กรอกไม่กี่เซนต์ เพื่อไม่ให้ซ้ำกับรายการอื่น เครดิตเข้าตามยอดที่โอนจริง")}</li>
      </ul>
    </form>
  );
}

/**
 * Follow a QR payment: ask how the deposit stands every few seconds while the page is in view (and
 * at once on coming back to it). Paid: a toast and the fresh state; closed: the fresh state.
 */
function useDepositWatch(deposit: { id: number; amount: number }, slow: boolean, enabled = true) {
  const { t } = useI18n();
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      if (stopped) return;
      if (document.visibilityState === "visible") {
        try {
          const r = await depositStatusAction(deposit.id);
          if (stopped) return;
          if (r.ok && r.data.status !== "awaiting" && r.data.status !== "pending") {
            if (r.data.status === "approved") {
              popup.success({
                key: `deposit-${deposit.id}`,
                title: t("เงินเข้าแล้ว!"),
                amount: t("{amount} เครดิต", { amount: baht(deposit.amount, deposit.amount % 100 === 0 ? 0 : 2) }),
                message: t("เครดิตกำลังเข้า พร้อมเล่นทุกค่าย"),
                action: { label: t("เข้าเล่นเลย"), href: "/#games" },
              });
            } else toast(t("รายการชำระเงินนี้ปิดแล้ว"));
            await refreshMember();
            return;
          }
        } catch {
          // offline for a moment: ask again next round
        }
      }
      timer = setTimeout(tick, slow ? 10_000 : 3_000);
    };
    timer = setTimeout(tick, 1_500);
    const onVisible = () => {
      if (document.visibilityState !== "visible" || stopped) return;
      clearTimeout(timer);
      timer = setTimeout(tick, 300);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [deposit.id, deposit.amount, slow, enabled, t]);
}

/** A QR deposit waiting for payment on the gateway's page. */
function PendingQr({ deposit, busy, run }: { deposit: NonNullable<Member["pendingDeposit"]>; busy: string | null; run: ReturnType<typeof useRun>["run"] }) {
  const { t, locale } = useI18n();
  const now = useClockSeconds(true);
  const left = now === null ? null : Math.max(0, Math.round(deposit.expiresAt / 1000 - now));
  useDepositWatch(deposit, left === 0);

  function pay() {
    if (deposit.payUrl) {
      window.location.assign(deposit.payUrl);
      return;
    }
    // The gateway gave no page yet (it answered slowly): ask again for this same deposit.
    void run("pay", () => createGatewayDepositAction({ amount: usd(deposit.amount).replace(/,/g, ""), promotionId: null, lang: locale }), (r) => window.location.assign(r.data.payUrl));
  }

  if (left === 0) {
    return (
      <div className="flex flex-col gap-3">
        <p role="status" className="rounded-2xl bg-velvet-950 p-3 text-sm leading-relaxed text-pretty text-mist">
          {t("หมดเวลาชำระ ${amount} ห้ามชำระ QR นี้อีก ถ้าชำระไปก่อนหมดเวลา ระบบจะตรวจสอบและเติมเครดิตให้อัตโนมัติ", { amount: usd(deposit.amount) })}
        </p>
        <button type="button" disabled={busy !== null} onClick={() => void run("cancel", () => cancelDepositAction(deposit.id))} className="btn btn-lg btn-gold w-full">
          {busy === "cancel" ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <ArrowDownToLine className="size-5" aria-hidden />}
          {t("สร้างรายการฝากใหม่")}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-velvet-950 py-3 pr-4 pl-4">
        <div>
          <p className="text-sm text-mist">{t("ยอดฝากผ่าน QR")}</p>
          <p className="font-display text-[1.75rem] leading-tight font-bold text-gold-300 tabular-nums">{formatDollars(deposit.amount)}</p>
        </div>
        {deposit.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={deposit.logo} alt="" width={44} height={44} className="size-11 shrink-0 object-contain" />
        ) : (
          <QrCode className="size-10 shrink-0 text-gold-400" aria-hidden />
        )}
      </div>
      {left !== null ? <p className={cx("text-sm", left < 120 ? "text-coral" : "text-mist")}>{t("ชำระภายใน {time}", { time: formatCountdown(left) })}</p> : null}
      <button type="button" disabled={busy !== null} onClick={pay} className="btn btn-lg btn-ruby gloss w-full">
        {busy === "pay" ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <QrCode className="size-5" aria-hidden />}
        {t("ไปหน้าชำระเงิน")}
      </button>
      <p role="status" className="flex items-center gap-2 text-sm text-mist">
        <LoaderCircle className="size-4 shrink-0 animate-spin text-gold-400" aria-hidden />
        {t("รอการชำระเงิน ระบบจะเติมเครดิตให้อัตโนมัติ")}
      </p>
      <ul className="flex flex-col gap-1 text-xs leading-snug text-dust">
        <li className="text-pretty">{t("สแกน QR แล้วยอดจะขึ้นให้เอง ถ้าโอนเองต้องโอนตามยอดที่หน้าชำระเงินแสดงทุกสตางค์ จากบัญชีที่ผูกไว้")}</li>
        <li className="text-pretty">{t("ห้ามโอนซ้ำ และห้ามโอนหลังหมดเวลา")}</li>
      </ul>
      <button type="button" disabled={busy !== null} onClick={() => void run("cancel", () => cancelDepositAction(deposit.id))} className="btn btn-ghost min-h-11 w-full text-sm">
        <X className="size-4" aria-hidden />
        {t("ยกเลิกรายการนี้")}
      </button>
    </div>
  );
}

function PendingDeposit({
  deposit,
  payer,
  busy,
  run,
}: {
  deposit: NonNullable<Member["pendingDeposit"]>;
  /** the member's own linked account, the only one the money may come from */
  payer: Member["bank"];
  busy: string | null;
  run: ReturnType<typeof useRun>["run"];
}) {
  const { t } = useI18n();
  const site = useSiteInfo();
  const now = useClockSeconds(deposit.status === "awaiting");
  const left = now === null ? null : Math.max(0, Math.round(deposit.expiresAt / 1000 - now));
  const [file, setFile] = useState<File | null>(null);
  const inputId = useId();
  // Accounts read from the bank's LINE notifications credit the transfer by themselves: watch for it.
  useDepositWatch(deposit, false, deposit.auto && deposit.status === "awaiting" && left !== 0);
  const [help, setHelp] = useState(false);
  const amountId = useId();

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("คัดลอก{what}แล้ว", { what: t(what) }));
    } catch {
      toast.error(t("คัดลอกไม่สำเร็จ"));
    }
  }

  if (deposit.status === "pending") {
    return (
      <div role="status" className="flex items-center gap-3 rounded-2xl bg-velvet-950 p-3">
        <LoaderCircle className="size-6 shrink-0 animate-spin text-gold-400" aria-hidden />
        <div>
          <p className="font-semibold text-cream">{t("รอเจ้าหน้าที่ตรวจสอบ {amount} เครดิต", { amount: baht(deposit.amount) })}</p>
          <p className="text-sm text-mist">{t("เครดิตจะเข้าอัตโนมัติเมื่ออนุมัติ")}</p>
        </div>
      </div>
    );
  }

  if (left === 0) {
    return (
      <div className="flex flex-col gap-3">
        <p role="status" className="rounded-2xl bg-velvet-950 p-3 text-sm text-mist">
          {deposit.auto
            ? t("รายการฝาก {amount} เครดิต หมดเวลาโอนแล้ว ถ้าโอนไปแล้วไม่เกิน 30 นาที ระบบยังเติมเครดิตให้เอง หรือติดต่อแอดมินพร้อมสลิป", { amount: baht(deposit.amount) })
            : t("รายการฝาก {amount} เครดิต หมดเวลาโอนแล้ว ถ้าโอนไปแล้วกรุณาติดต่อแอดมินพร้อมสลิป", { amount: baht(deposit.amount) })}
        </p>
        <button type="button" disabled={busy !== null} onClick={() => void run("cancel", () => cancelDepositAction(deposit.id))} className="btn btn-lg btn-gold w-full">
          {busy === "cancel" ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <ArrowDownToLine className="size-5" aria-hidden />}
          {t("สร้างรายการฝากใหม่")}
        </button>
      </div>
    );
  }

  const bank = deposit.bank;
  const amountText = (deposit.amount / 100).toFixed(2);
  const slipRequired = !!site?.wallet.slipRequired;
  const needSlip = slipRequired && !deposit.hasSlip;
  // Tell the staff, with a slip first when the back office asks for one: the way for accounts staff check
  // by hand, and the fallback for automatic ones.
  const slipSection = (
    <>
        {slipRequired ? (
          <div className="flex flex-col gap-2">
            <label htmlFor={inputId} className="btn btn-outline min-h-11 w-full cursor-pointer text-sm">
              <ImageUp className="size-4" aria-hidden />
              {deposit.hasSlip ? t("เปลี่ยนรูปสลิป") : file ? file.name : t("เลือกรูปสลิปการโอน")}
            </label>
            <input id={inputId} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            {file ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  const form = new FormData();
                  form.set("depositId", String(deposit.id));
                  form.set("slip", file);
                  void run("slip", () => uploadSlipAction(form), () => setFile(null));
                }}
                className="btn btn-gold min-h-11 w-full text-sm"
              >
                {busy === "slip" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <ImageUp className="size-4" aria-hidden />}
                {t("อัปโหลดสลิป")}
              </button>
            ) : null}
            {deposit.hasSlip ? (
              <p className="flex items-center gap-1.5 text-sm text-jade">
                <Check className="size-4" aria-hidden />
                {t("แนบสลิปแล้ว")}
              </p>
            ) : null}
          </div>
        ) : null}

        <button
          type="button"
          disabled={busy !== null || needSlip}
          onClick={() =>
            void run(
              "confirm",
              () => confirmDepositAction(deposit.id),
              undefined,
              () => ({
                tone: "info",
                title: t("แจ้งโอนแล้ว"),
                amount: t("{amount} เครดิต", { amount: amountText }),
                message: t("รอเจ้าหน้าที่ตรวจสอบ เครดิตจะเข้าอัตโนมัติเมื่ออนุมัติ"),
              }),
            )
          }
          className="btn btn-lg btn-ruby gloss w-full"
        >
          {busy === "confirm" ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <Check className="size-5" aria-hidden />}
          {t("ฉันโอนแล้ว แจ้งเจ้าหน้าที่")}
        </button>
        {needSlip ? <p className="-mt-1 text-center text-xs text-dust">{t("แนบสลิปการโอนก่อนกดยืนยัน")}</p> : null}
    </>
  );
  return (
    <div className="flex flex-col gap-3">
      {bank ? <TransferTo bank={bank} onCopy={() => copy(accountDigits(bank.account), "เลขบัญชี")} /> : null}
      <section aria-labelledby={amountId} className="flex flex-col gap-1.5">
        <h3 id={amountId} className="text-sm text-mist">
          {t("ยอดที่ต้องโอน")}
        </h3>
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-velvet-950 py-2 pr-1 pl-4">
          <span className="font-display text-[1.75rem] font-bold text-gold-300 tabular-nums">{t("{amount} เครดิต", { amount: baht(deposit.amount) })}</span>
          <button type="button" onClick={() => copy(amountText, "ยอดเงิน")} className="btn btn-ghost min-h-11 text-sm">
            <Copy className="size-4" aria-hidden />
            {t("คัดลอก")}
          </button>
        </div>
        <p className="text-sm text-mist text-pretty">
          {deposit.auto ? t("โอนยอดนี้ให้ตรงทุกสตางค์ ระบบเติมเครดิตให้อัตโนมัติ ไม่ต้องแนบสลิป") : t("โอนยอดนี้ให้ตรงทุกสตางค์ เพื่อให้ตรวจสอบได้เร็ว")}
        </p>
      </section>
      <SenderRule payer={payer} />
      {left !== null ? (
        <p className={cx("text-sm", left < 120 ? "text-coral" : "text-mist")}>{t("โอนภายใน {time}", { time: formatCountdown(left) })}</p>
      ) : null}

      {deposit.auto ? (
        <>
          <p role="status" className="flex items-center gap-2.5 rounded-2xl bg-velvet-950 p-3 text-sm text-mist">
            <LoaderCircle className="size-4 shrink-0 animate-spin text-gold-400" aria-hidden />
            {t("รอเงินเข้า เครดิตจะเข้าเองภายในไม่กี่วินาทีหลังโอน")}
          </p>
          {help ? (
            slipSection
          ) : (
            <button type="button" onClick={() => setHelp(true)} className="btn btn-ghost min-h-11 w-full text-sm">
              {slipRequired ? t("โอนแล้วแต่เครดิตไม่เข้า? แนบสลิปให้เจ้าหน้าที่ตรวจ") : t("โอนแล้วแต่เครดิตไม่เข้า? แจ้งเจ้าหน้าที่ตรวจ")}
            </button>
          )}
        </>
      ) : (
        slipSection
      )}
      <button type="button" disabled={busy !== null} onClick={() => void run("cancel", () => cancelDepositAction(deposit.id))} className="btn btn-ghost min-h-11 w-full text-sm">
        <X className="size-4" aria-hidden />
        {t("ยกเลิกรายการนี้")}
      </button>
    </div>
  );
}

/**
 * Where the money goes: the bank, the account holder, and the number large enough to read across into a
 * banking app, with one tap to copy it (digits only, as banking apps take it).
 */
function TransferTo({ bank, onCopy }: { bank: { bank: string; account: string; name: string }; onCopy: () => void }) {
  const { t } = useI18n();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="rounded-2xl border border-velvet-700 bg-velvet-950 p-3">
      <h3 id={headingId} className="flex items-center gap-2 text-[0.9375rem] font-semibold text-cream">
        <Landmark className="size-5 text-gold-400" aria-hidden />
        {t("โอนเข้าบัญชีนี้")}
      </h3>
      <div className="mt-3 flex items-center gap-3">
        <BankLogo code={bank.bank} size={40} />
        <div className="min-w-0 text-sm leading-snug">
          <p className="font-semibold text-cream">{t(BANK_NAMES[bank.bank] ?? bank.bank)}</p>
          <p className="text-mist">
            {t("ชื่อบัญชี")}{" "}
            {/* A name wraps between its words only: Thai line breaking would split a word it does not know. */}
            <span className="font-semibold text-cream">
              {bank.name.split(/\s+/).map((word, i) => (
                <Fragment key={i}>
                  {i > 0 ? " " : null}
                  <span className="whitespace-nowrap">{word}</span>
                </Fragment>
              ))}
            </span>
          </p>
        </div>
      </div>
      <p className="mt-3 text-sm text-mist">{t("เลขบัญชี")}</p>
      <p className="font-display text-[1.625rem] leading-tight font-bold tracking-wide text-cream tabular-nums">{formatAccountNo(bank.account)}</p>
      <button type="button" onClick={onCopy} className="btn btn-outline mt-3 min-h-11 w-full text-sm">
        <Copy className="size-4" aria-hidden />
        {t("คัดลอกเลขบัญชี")}
      </button>
    </section>
  );
}

/** The money must come from the member's own registered account: which one that is, and what happens otherwise. */
function SenderRule({ payer }: { payer: Member["bank"] }) {
  const { t } = useI18n();
  return (
    <div className="flex gap-2.5 rounded-2xl border border-coral/45 bg-coral/10 p-3 text-sm leading-snug">
      <TriangleAlert className="mt-0.5 size-5 shrink-0 text-coral" aria-hidden />
      <div className="flex min-w-0 flex-col gap-1.5">
        <p className="font-semibold text-cream text-pretty">{t("เลขบัญชีที่โอนมาต้องตรงกับบัญชีที่สมัครไว้เท่านั้น")}</p>
        {payer ? (
          <p className="flex items-center gap-2 text-cream">
            <BankLogo code={payer.code} size={20} />
            <span className="min-w-0">{t("บัญชีของคุณ: {bank} {account}", { bank: t(BANK_SHORT[payer.code] ?? payer.code), account: payer.account })}</span>
          </p>
        ) : null}
        <p className="text-mist text-pretty">{t("ถ้าโอนจากบัญชีอื่น เครดิตอาจไม่เข้า และต้องรอเจ้าหน้าที่ตรวจสอบ")}</p>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- withdraw */

/**
 * The member's credit in Pussy888 and 918Kiss, read live from the games for a member with an account in either, only
 * while the withdraw tab is shown (a read waits on slow games, and the site's actions run one at a time): each time it
 * is shown, whenever the main balance or the moves into games change (as a move does), and after a refusal (`round`).
 * `checking` while the read for what the member holds now is out.
 */
function useGameCredit(member: Member, round: number, active: boolean) {
  const has = member.transfer.games.some((g) => g.ready && g.account);
  const key = `${member.siteBalance}|${member.transfer.inFlight}|${round}`;
  const [read, setRead] = useState<{ key: string; games: TransferBalance[] } | null>(null);
  useEffect(() => {
    if (!has || !active) return;
    let live = true;
    transferBalancesAction()
      .then((r) => {
        if (live) setRead({ key, games: r.ok ? r.data.games : [] });
      })
      .catch(() => {
        if (live) setRead({ key, games: [] });
      });
    return () => {
      live = false;
    };
  }, [has, active, key]);
  return { checking: has && active && read?.key !== key, games: read?.games ?? [] };
}

/**
 * Pussy888 and 918Kiss keep their own credit, which cannot be withdrawn from there: a game holding some shows it with
 * the way back to the main wallet, one tap away, and the withdrawal waits until then (the server refuses it too).
 */
function GameCreditNote({ member, credit }: { member: Member; credit: ReturnType<typeof useGameCredit> }) {
  const { t } = useI18n();
  const { openTransfer } = useUI();
  if (member.transfer.inFlight > 0) {
    return (
      <p role="status" className="mb-3 rounded-2xl border border-gold-700 bg-velvet-950 px-3 py-2.5 text-sm text-mist text-pretty">
        {t("มีรายการโยกเครดิตกับเกมที่ยังไม่เสร็จ รอให้เสร็จก่อนแล้วค่อยถอน")}
      </p>
    );
  }
  const holding = credit.games.filter((g) => g.ok && g.balance > 0);
  // A game this site cannot ask is left out, as the server leaves it out.
  const silent = credit.games.filter((g) => !g.ok && member.transfer.games.some((x) => x.product === g.product && x.ready));
  if (holding.length === 0 && silent.length === 0) return null;
  return (
    <div role="status" className="mb-3 rounded-2xl border border-coral/45 bg-coral/10 px-3 py-2.5 text-sm text-cream">
      {holding.length > 0 ? (
        <>
          <p className="font-semibold text-pretty">{t("ถอนได้เมื่อไม่มีเครดิตค้างในเกม โยกกลับกระเป๋าหลักก่อน")}</p>
          <ul className="mt-2 flex flex-col gap-2">
            {holding.map((g) => (
              <li key={g.product} className="flex flex-wrap items-center justify-between gap-2">
                <span className="tabular-nums">{t("{game} มีเครดิต {credits} เครดิต", { game: TRANSFER_GAME_NAME[g.product], credits: formatCredits(g.balance) })}</span>
                <button type="button" aria-haspopup="dialog" onClick={() => openTransfer(g.product, "out")} className="btn btn-outline min-h-10 px-3 text-sm">
                  <ArrowUpFromLine className="size-4" aria-hidden />
                  {t("โยกออกจาก {game}", { game: TRANSFER_GAME_NAME[g.product] })}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {silent.map((g) => (
        <p key={g.product} className={cx("text-mist text-pretty", holding.length > 0 && "mt-2")}>
          {t("ตรวจเครดิตใน {game} ไม่ได้ในตอนนี้ ลองใหม่อีกสักครู่", { game: TRANSFER_GAME_NAME[g.product] })}
        </p>
      ))}
    </div>
  );
}

/**
 * Withdraw: everything in the main wallet, nothing to type. The card shows what that comes to (in whole steps of $0.10:
 * less than a step stays) and the dollars that reach the bank; the server works it out again as the request is made,
 * within the maximum per withdrawal and the VIP level's day (the rest then waits for the next withdrawal). Credit in
 * Pussy888 or 918Kiss holds it back until moved to the main wallet.
 */
function WithdrawCard({ member, active }: { member: Member; active: boolean }) {
  const { t, locale, href } = useI18n();
  const shortDate = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
  const site = useSiteInfo();
  const { busy, run } = useRun();
  const [round, setRound] = useState(0);
  const credit = useGameCredit(member, round, active);
  const wallet = site?.wallet;
  // What the member holds right now (the server has the last word). Under a withdrawal cap (อั้นถอน), what is above
  // what may still be withdrawn is cut as they withdraw: the card says so, and asks before it happens.
  const available = totalBalance(member);
  const capLeft = member.guard?.cap?.left ?? null;
  // The same reckoning the server makes (lib/credits withdrawUnderCap); `cut` is what a withdrawal now would cut.
  const take = wallet ? withdrawUnderCap(available, capLeft, { min: wallet.withdrawMin, max: wallet.withdrawMax }) : null;
  const cut = capLeft !== null ? Math.max(0, available - capLeft) : 0;
  const dust = available - cut - withdrawableUnits(available - cut);
  const timesLeft = wallet ? Math.max(0, wallet.withdrawPerDay - member.withdrawalsToday) : 1;
  const inCredits = (u: number) => ({ credits: formatCredits(u), amount: usd(u) });
  const inGames = member.transfer.inFlight > 0 || credit.games.some((g) => g.ok && g.balance > 0);
  const held = !take?.ok || timesLeft <= 0 || inGames || credit.checking;

  // A move into a game not settled yet: look again now and then, so the line goes and the button comes back by itself.
  useEffect(() => {
    if (!active || member.transfer.inFlight <= 0) return;
    const timer = setInterval(() => void refreshMember(), 20_000);
    return () => clearInterval(timer);
  }, [active, member.transfer.inFlight]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (held) return;
    // Credit cut is gone for good: the member says yes first.
    if (cut > 0 && take?.ok && !window.confirm(t("ถอน {n} เครดิต และตัดยอดที่เกินอั้นถอน {cut} เครดิตทิ้ง ยืนยันหรือไม่", { n: formatCredits(take.units), cut: formatCredits(cut) }))) return;
    let sent = false;
    void run(
      "withdraw",
      () => withdrawAllAction(),
      () => {
        sent = true;
      },
      (ok) => ({
        tone: "info",
        title: t("ส่งคำขอถอนแล้ว"),
        amount: t("{n} เครดิต", { n: formatCredits(ok.data.amount) }),
        message:
          ok.data.cut > 0
            ? ok.data.capped
              ? t("รอเจ้าหน้าที่โอน {amount} เข้าบัญชีของคุณ ตัดยอดที่เกินอั้นถอน {cut} เครดิตแล้ว ยอดที่เหลือถอนได้ครั้งถัดไป", {
                  amount: formatDollars(ok.data.amount),
                  cut: formatCredits(ok.data.cut),
                })
              : t("รอเจ้าหน้าที่โอน {amount} เข้าบัญชีของคุณ ตัดยอดที่เกินอั้นถอน {cut} เครดิตแล้ว", { amount: formatDollars(ok.data.amount), cut: formatCredits(ok.data.cut) })
            : ok.data.capped
              ? t("รอเจ้าหน้าที่โอน {amount} เข้าบัญชีของคุณ ยอดที่เหลือถอนได้ครั้งถัดไป", { amount: formatDollars(ok.data.amount) })
              : t("รอเจ้าหน้าที่โอน {amount} เข้าบัญชีของคุณ ระบบจะแจ้งทันทีเมื่อโอนเสร็จ", { amount: formatDollars(ok.data.amount) }),
      }),
    ).finally(() => {
      // Refused: the games may be why, so they are read again (a withdrawal made changes the balance, which reads them anyway).
      if (!sent) setRound((n) => n + 1);
    });
  }

  return (
    <Panel>
      {member.withdrawalsPending > 0 ? (
        <p role="status" className="mb-3 flex items-center gap-2 rounded-2xl bg-velvet-950 px-3 py-2.5 text-sm text-mist">
          <LoaderCircle className="size-4 shrink-0 animate-spin text-gold-400" aria-hidden />
          {t("รายการถอน {n} รายการกำลังดำเนินการ แจ้งให้ทราบทันทีเมื่อโอนแล้ว", { n: member.withdrawalsPending })}
        </p>
      ) : null}
      <GameCreditNote member={member} credit={credit} />
      {member.turnoverRequired > 0 ? (
        // Why a withdrawal may be refused, where the member is about to ask for one, and which bonuses it comes from
        <div className="mb-3 rounded-2xl border border-gold-700 bg-velvet-950 px-3 py-2.5 text-sm leading-relaxed text-mist">
          <p>{t("ต้องทำยอดเล่นอีก {amount} เครดิต จากโบนัสก่อนถอนเงิน (อัปเดตจากรายงานของแต่ละค่ายทุก 10 นาที)", { amount: baht(member.turnoverRequired) })}</p>
          <Link href={href("/help#turnover")} className="mt-1 inline-flex min-h-8 items-center text-xs font-semibold text-gold-300 underline underline-offset-4 hover:text-gold-200">
            {t("เทิร์นคืออะไร คิดยังไง")}
          </Link>
          {member.turnoverFrom.length > 0 ? (
            <>
              <p className="mt-1.5 text-xs text-dust">{t("เงื่อนไขมาจากโบนัสที่รับล่าสุด")}</p>
              <ul className="mt-1 flex flex-col gap-0.5 text-xs">
                {member.turnoverFrom.map((b) => (
                  <li key={`${b.kind}-${b.at}`} className="flex justify-between gap-2">
                    <span className="min-w-0 truncate">
                      {t(KIND_LABEL[b.kind] ?? b.kind)}
                      {b.note ? ` · ${t(b.note)}` : ""}
                    </span>
                    <span className="flex shrink-0 items-center gap-1 tabular-nums">
                      <Credits text={formatCredits(b.amount)} /> · {shortDate.format(new Date(b.at))}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
      {member.guard?.cap ? (
        // The withdrawal cap of the condition the member is under, and what a withdrawal now would cut.
        <div role="status" className="mb-3 rounded-2xl border border-gold-700 bg-velvet-950 px-3 py-2.5 text-sm leading-relaxed text-mist">
          <p className="text-pretty">{t("อั้นถอน: ถอนได้สูงสุดอีก {credits} เครดิต จากโบนัสที่รับ", { credits: formatCredits(member.guard.cap.left) })}</p>
          {cut > 0 && take?.ok ? <p className="mt-1 text-coral text-pretty">{t("ยอดที่เกิน {credits} เครดิตจะถูกตัดทิ้งเมื่อกดถอน", { credits: formatCredits(cut) })}</p> : null}
          {take && !take.ok && take.short === "cap" && wallet ? (
            // The cap leaves less than the minimum: nothing can be withdrawn (nor cut) until the condition ends.
            <p className="mt-1 text-coral text-pretty">
              {t("อั้นถอนเหลือให้ถอนอีก {room} เครดิต น้อยกว่าขั้นต่ำการถอน {min} เครดิต", { room: formatCredits(member.guard.cap.left), min: formatCredits(withdrawLeast(wallet.withdrawMin)) })}
            </p>
          ) : null}
        </div>
      ) : null}
      {member.bank ? (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <div className="flex items-center gap-3 rounded-2xl bg-velvet-950 p-3 text-sm">
            <BankLogo code={member.bank.code} size={36} />
            <div className="min-w-0">
              <p className="font-semibold text-cream">{t(BANK_NAMES[member.bank.code] ?? member.bank.code)}</p>
              <p className="text-mist tabular-nums">
                {member.bank.account} · {member.bank.name}
              </p>
            </div>
          </div>
          {/* Everything in the main wallet: what it comes to, and the dollars that reach the bank. */}
          <div aria-live="polite" className="rounded-2xl bg-velvet-950 p-3">
            <p className="text-[0.9375rem] font-medium text-cream">{t("ถอนทั้งหมด")}</p>
            {take?.ok ? (
              <>
                <p className="mt-0.5 text-2xl font-semibold text-gold-300 tabular-nums">{t("{n} เครดิต", { n: formatCredits(take.units) })}</p>
                <p className="text-sm text-mist tabular-nums">{t("= {amount} โอนเข้าบัญชีของคุณ", { amount: formatDollars(take.units) })}</p>
                {take.capped ? (
                  <p className="mt-1.5 text-sm text-gold-300 text-pretty">{t("ครั้งนี้ถอนได้สูงสุด {credits} เครดิต (${amount}) ยอดที่เหลือถอนครั้งถัดไป", inCredits(take.units))}</p>
                ) : null}
                {dust > 0 ? (
                  <p className="mt-1 text-xs text-dust text-pretty">{t("เศษ {n} เครดิตที่ไม่ถึง {step} เครดิต ({usd}) ไม่ถอน จะอยู่ในกระเป๋าต่อ", { n: formatCredits(dust), step: formatCredits(WITHDRAW_STEP), usd: formatDollars(WITHDRAW_STEP) })}</p>
                ) : null}
              </>
            ) : inGames ? (
              // Credit in a game first: the note above says how, and "not enough" would say the wrong thing.
              <p className="mt-1 text-sm text-mist text-pretty">{t("โยกเครดิตจากเกมกลับกระเป๋าหลักก่อน แล้วยอดที่ถอนได้จะแสดงที่นี่")}</p>
            ) : cut > 0 ? null : wallet ? (
              <p className="mt-1 text-sm text-coral text-pretty">{t("ยอดไม่พอถอน ต้องมีอย่างน้อย {credits} เครดิต (${amount}) จึงจะถอนได้", inCredits(withdrawLeast(wallet.withdrawMin)))}</p>
            ) : null}
          </div>
          {wallet ? (
            <p className={cx("-mt-1 text-sm", timesLeft > 0 ? "text-mist" : "text-coral")}>
              {timesLeft > 0 ? t("วันนี้ถอนได้อีก {n} ครั้ง", { n: timesLeft }) : t("ถอนได้วันละ {n} ครั้ง", { n: wallet.withdrawPerDay })}
            </p>
          ) : null}
          <button type="submit" disabled={busy !== null || held} className="btn btn-lg btn-outline w-full">
            {busy === "withdraw" || credit.checking ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <ArrowUpFromLine className="size-5" aria-hidden />}
            {take?.ok ? t("ถอนทั้งหมด {n} เครดิต", { n: formatCredits(take.units) }) : t("ถอนทั้งหมด")}
          </button>
          <ul className="flex flex-col gap-1 text-xs text-dust">
            <li>{t("ออกจากหน้าเล่นที่เปิดค้างไว้ก่อนกดถอน เพื่อให้ดึงเครดิตกลับมาได้ครบ")}</li>
            {wallet ? (
              <li>
                {t("ถอนครั้งละทั้งหมดในกระเป๋าหลัก ขั้นต่ำ {min} เครดิต (${minUsd}) สูงสุดครั้งละ {max} เครดิต (${maxUsd}) วันละ {n} ครั้ง", {
                  min: formatCredits(withdrawLeast(wallet.withdrawMin)),
                  max: formatCredits(wallet.withdrawMax),
                  minUsd: usd(withdrawLeast(wallet.withdrawMin)),
                  maxUsd: usd(wallet.withdrawMax),
                  n: wallet.withdrawPerDay,
                })}
              </li>
            ) : null}
            <li>{t("เงินโอนเข้าบัญชีที่ผูกไว้เท่านั้น ต้องการเปลี่ยนบัญชีกรุณาติดต่อแอดมิน")}</li>
          </ul>
        </form>
      ) : (
        <BankForm />
      )}
    </Panel>
  );
}

/** The banks staff switched on, as logo tiles (real radio buttons: arrow keys move between them). */
function BankPicker({ value, onChange, error }: { value: string; onChange: (code: string) => void; error?: string | null }) {
  const { t } = useI18n();
  const site = useSiteInfo();
  const name = useId();
  const codes = site?.banks ?? BANKS.map((b) => b.code);
  return (
    <fieldset>
      <legend className="mb-1.5 block text-[0.9375rem] font-medium text-cream">{t("ธนาคาร")}</legend>
      <div className="grid grid-cols-4 gap-2">
        {codes.map((code) => (
          <label
            key={code}
            className="group relative flex min-h-[5.5rem] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-velvet-700 bg-velvet-950 px-1 py-2 text-center transition-colors has-checked:border-gold-400 has-checked:bg-velvet-800 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-gold-300"
          >
            <input type="radio" name={name} value={code} checked={value === code} onChange={() => onChange(code)} className="sr-only" />
            <Check className="absolute top-1.5 right-1.5 hidden size-3.5 text-gold-400 group-has-checked:block" aria-hidden />
            <BankLogo code={code} size={36} />
            <span className="text-[0.75rem] leading-tight text-balance text-mist group-has-checked:text-cream">{t(BANK_SHORT[code] ?? code)}</span>
          </label>
        ))}
      </div>
      {value ? <p className="mt-2 text-sm text-mist">{t(BANK_NAMES[value] ?? value)}</p> : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-coral">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

function BankForm({ intro }: { intro?: string }) {
  const { t } = useI18n();
  const { busy, run } = useRun();
  const [bankCode, setBankCode] = useState("");
  const [account, setAccount] = useState("");
  const [name, setName] = useState("");
  const [tried, setTried] = useState(false);
  const ids = { account: useId(), name: useId() };
  const trimmed = name.trim().replace(/\s+/g, " ");
  // The rules the server checks too, shown under each field once the member has tried.
  const errors = {
    bank: bankCode ? null : t("เลือกธนาคาร"),
    account: account.length >= 8 && account.length <= 16 ? null : t("เลขบัญชีต้องเป็นตัวเลข 8 ถึง 16 หลัก"),
    name: trimmed.length >= 4 && trimmed.includes(" ") ? null : t("กรอกชื่อและนามสกุลตามบัญชีธนาคาร"),
  };
  const show = (field: keyof typeof errors) => (tried ? errors[field] : null);
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (errors.bank || errors.account || errors.name) {
          toast.error(errors.bank ?? errors.account ?? errors.name ?? "");
          if (!errors.bank) document.getElementById(errors.account ? ids.account : ids.name)?.focus();
          return;
        }
        void run("bank", () => setBankAction({ bankCode, account, name: trimmed }), undefined, () => ({
          tone: "success",
          mood: "love",
          title: t("ผูกบัญชีรับเงินแล้ว"),
          message: t("ฝากและถอนผ่านบัญชีนี้ได้เลย"),
        }));
      }}
      className="flex flex-col gap-3"
    >
      <p className="text-sm text-mist">{intro ?? t("ผูกบัญชีธนาคารที่จะรับเงินถอน ชื่อบัญชีต้องตรงกับชื่อของคุณ ตั้งได้ครั้งเดียว")}</p>
      <BankPicker value={bankCode} onChange={setBankCode} error={show("bank")} />
      <label className="block">
        <span className="mb-1.5 block text-[0.9375rem] font-medium text-cream">{t("เลขบัญชี")}</span>
        <input
          id={ids.account}
          inputMode="numeric"
          value={account}
          onChange={(e) => setAccount(e.target.value.replace(/\D/g, "").slice(0, 15))}
          aria-invalid={show("account") ? true : undefined}
          aria-describedby={show("account") ? `${ids.account}-error` : undefined}
          className="field-input tabular-nums"
        />
        {show("account") ? (
          <span id={`${ids.account}-error`} className="mt-1.5 block text-sm text-coral">
            {show("account")}
          </span>
        ) : null}
      </label>
      <label className="block">
        <span className="mb-1.5 block text-[0.9375rem] font-medium text-cream">{t("ชื่อ-นามสกุลตามบัญชี")}</span>
        <input
          id={ids.name}
          value={name}
          onChange={(e) => setName(e.target.value.slice(0, 100))}
          autoComplete="name"
          aria-invalid={show("name") ? true : undefined}
          aria-describedby={show("name") ? `${ids.name}-error` : undefined}
          className="field-input"
        />
        {show("name") ? (
          <span id={`${ids.name}-error`} className="mt-1.5 block text-sm text-coral">
            {show("name")}
          </span>
        ) : null}
      </label>
      <button type="submit" disabled={busy !== null} className="btn btn-lg btn-gold w-full">
        {busy === "bank" ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <Landmark className="size-5" aria-hidden />}
        {t("บันทึกบัญชีรับเงิน")}
      </button>
    </form>
  );
}

/* ---------------------------------------------------------------- rewards */

function RewardsCard({ member }: { member: Member }) {
  const { t } = useI18n();
  const site = useSiteInfo();
  // While VIP levels are on, the member's level sets the cashback rate.
  const tier = useTier(member);
  const cashbackBp = tier ? tier.tier.cashbackBp : (site?.rewards.cashbackBp ?? 0);
  const { busy, run } = useRun();
  const [code, setCode] = useState("");
  return (
    <Panel>
      <div className="mb-3 rounded-2xl bg-velvet-950 px-3 py-2.5 text-sm">
        <p className="flex items-center justify-between">
          <span className="text-mist">{t("แต้มสะสม")}</span>
          <span className="font-semibold text-gold-300 tabular-nums">{member.points.toLocaleString("en-US")}</span>
        </p>
        {site?.points.enabled && site.points.every > 0 && site.points.points > 0 ? (
          <p className="mt-1 text-xs text-dust">
            {t("ฝากทุก {amount} เครดิต ได้ {n} แต้ม ใช้หมุนกงล้อหรือแลกเป็นเครดิตได้ที่หน้าแรก", { amount: formatMoney(site.points.every / 100, 0), n: site.points.points })}
          </p>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-velvet-950 p-3">
          <p className="text-xs text-dust">{t("คืนยอดเสียรายสัปดาห์")}</p>
          <p className="mt-0.5 text-lg font-semibold text-cream">
            <Credits text={baht(member.cashback)} />
          </p>
          <button type="button" disabled={busy !== null || member.cashback < 100} onClick={() =>
              void run("cashback", () => claimAction("cashback"), undefined, (r) => ({
                tone: "reward",
                title: t("รับยอดเงินคืนแล้ว"),
                amount: t("{amount} เครดิต", { amount: r.vars?.amount ?? "" }),
                message: t("เครดิตเข้าแล้ว พร้อมเล่นทุกค่าย"),
                action: { label: t("เข้าเล่นเลย"), href: "/#games" },
              }))
            } className="btn btn-gold mt-2 min-h-11 w-full text-sm">
            {busy === "cashback" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
            {t("รับเป็นเครดิต")}
          </button>
        </div>
        <div className="rounded-2xl bg-velvet-950 p-3">
          <p className="text-xs text-dust">{t("ค่าแนะนำเพื่อน")}</p>
          <p className="mt-0.5 text-lg font-semibold text-cream">
            <Credits text={baht(member.affiliate)} />
          </p>
          <button type="button" disabled={busy !== null || member.affiliate < 100} onClick={() =>
              void run("affiliate", () => claimAction("affiliate"), undefined, (r) => ({
                tone: "reward",
                title: t("รับค่าแนะนำแล้ว"),
                amount: t("{amount} เครดิต", { amount: r.vars?.amount ?? "" }),
                message: t("เครดิตเข้าแล้ว พร้อมเล่นทุกค่าย"),
                action: { label: t("เข้าเล่นเลย"), href: "/#games" },
              }))
            } className="btn btn-gold mt-2 min-h-11 w-full text-sm">
            {busy === "affiliate" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
            {t("รับเป็นเครดิต")}
          </button>
        </div>
      </div>
      {cashbackBp > 0 ? (
        <p className="mt-2 text-xs text-dust">{t("คืน {pct}% ของยอดเสียสุทธิทุกสัปดาห์ (จันทร์ถึงอาทิตย์) จ่ายหลังจบสัปดาห์", { pct: cashbackBp / 100 })}</p>
      ) : null}
      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run("voucher", () => voucherAction(code), () => setCode(""), (r) => ({
            tone: "reward",
            mood: "wow",
            title: t("ใช้คูปองสำเร็จ"),
            amount: t("{amount} เครดิต", { amount: r.vars?.amount ?? "" }),
            message: t("เครดิตเข้าแล้ว พร้อมเล่นทุกค่าย"),
            action: { label: t("เข้าเล่นเลย"), href: "/#games" },
          }));
        }}
      >
        <label className="sr-only" htmlFor="voucher-code">
          {t("รหัสคูปอง")}
        </label>
        <input id="voucher-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20))} placeholder={t("รหัสคูปอง")} className="field-input min-w-0 flex-1 uppercase" />
        <button type="submit" disabled={busy !== null || code.length < 4} className="btn btn-outline min-h-11 shrink-0 px-4 text-sm">
          {busy === "voucher" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Ticket className="size-4" aria-hidden />}
          {t("ใช้คูปอง")}
        </button>
      </form>
    </Panel>
  );
}

/* ---------------------------------------------------------------- what a bonus came from */

const KIND_LABEL: Record<string, string> = {
  deposit: "ฝากเงิน",
  withdraw: "ถอนเงิน",
  bonus: "โบนัสโปรโมชั่น",
  voucher: "คูปอง",
  adjust: "เจ้าหน้าที่เติมเครดิต",
  game: "รางวัลกิจกรรม",
  level_bonus: "โบนัสเลื่อนระดับ VIP",
  cashback_claim: "รับยอดเงินคืน",
  aff_transfer: "รับค่าแนะนำเพื่อน",
  "cashback:cashback_earn": "คืนยอดเสีย",
  "affiliate:aff_earn": "ค่าแนะนำเพื่อน",
};

/* ---------------------------------------------------------------- password */

/** The member's birthday for the birthday promotions: entered once, after which only staff change it. */
function BirthdayCard({ member }: { member: Member }) {
  const { t, locale } = useI18n();
  const { busy, run } = useRun();
  const [date, setDate] = useState("");
  const [today] = useState(() => new Date());
  // The youngest a member may be: 18 today (the server checks it again)
  const latest = new Date(Date.UTC(today.getFullYear() - 18, today.getMonth(), today.getDate())).toISOString().slice(0, 10);
  const shown = member.birthday
    ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${member.birthday.date}T00:00:00Z`))
    : null;
  return (
    <Card icon={<Cake className="size-5" aria-hidden />} title={t("วันเกิด")}>
      {shown ? (
        <div className="flex flex-col gap-1">
          <p className="font-display text-lg text-cream">{shown}</p>
          <p className="text-xs text-dust">{t("ใช้รับโปรวันเกิด ถ้าต้องการแก้ กรุณาติดต่อแอดมิน")}</p>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run("birthday", () => setBirthdayAction({ date }), undefined, () => ({
              tone: "success",
              mood: "happy",
              title: t("บันทึกวันเกิดแล้ว"),
              message: t("รับโปรวันเกิดได้เมื่อกรอกไว้ล่วงหน้าอย่างน้อย 30 วัน"),
            }));
          }}
        >
          <label className="flex flex-col gap-1.5 text-sm text-mist">
            {t("วัน เดือน ปีเกิด")}
            <input type="date" value={date} max={latest} min="1900-01-01" onChange={(e) => setDate(e.target.value)} className="field-input tabular-nums" required />
          </label>
          <button type="submit" disabled={busy !== null || !date} className="btn btn-outline min-h-11 w-full text-sm">
            {busy === "birthday" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
            {t("บันทึกวันเกิด")}
          </button>
          <p className="text-xs text-dust">{t("ใช้รับโปรวันเกิด กรอกได้ครั้งเดียว ตรวจให้ถูกต้องก่อนบันทึก และต้องกรอกไว้ล่วงหน้าอย่างน้อย 30 วันก่อนวันเกิด")}</p>
        </form>
      )}
    </Card>
  );
}

function PasswordCard({ mustChange }: { mustChange: boolean }) {
  const { t } = useI18n();
  const { busy, run } = useRun();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  return (
    <Card icon={<KeyRound className="size-5" aria-hidden />} title={t("เปลี่ยนรหัสผ่านเว็บ")}>
      {mustChange ? (
        // A member staff signed up: the password they were given is one staff know.
        <p className="mb-3 rounded-xl bg-gold-700/20 px-3.5 py-3 text-sm font-medium text-gold-200">
          {t("พนักงานตั้งรหัสผ่านนี้ให้ ตั้งรหัสผ่านของคุณเองเพื่อความปลอดภัย ใส่รหัสที่ได้รับเป็นรหัสผ่านปัจจุบัน")}
        </p>
      ) : null}
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run("password", () => changePasswordAction({ current, next }), () => {
            setCurrent("");
            setNext("");
          }, () => ({ tone: "success", mood: "happy", title: t("เปลี่ยนรหัสผ่านแล้ว"), message: t("ครั้งหน้าเข้าสู่ระบบด้วยรหัสผ่านใหม่") }));
        }}
      >
        <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder={t("รหัสผ่านปัจจุบัน")} className="field-input" aria-label={t("รหัสผ่านปัจจุบัน")} />
        <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} placeholder={t("รหัสผ่านใหม่ อย่างน้อย 4 ตัวอักษร")} className="field-input" aria-label={t("รหัสผ่านใหม่")} />
        <button type="submit" disabled={busy !== null || !current || next.length < 4} className="btn btn-outline min-h-11 w-full text-sm">
          {busy === "password" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
          {t("บันทึกรหัสผ่านใหม่")}
        </button>
        <p className="text-xs text-dust">{t("รหัสผ่านนี้ใช้เข้าเว็บ ทุกค่ายเปิดผ่านเว็บได้เลยโดยไม่ต้องใช้รหัสอื่น")}</p>
      </form>
    </Card>
  );
}
