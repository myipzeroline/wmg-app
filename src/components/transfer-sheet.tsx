"use client";

import { ArrowDownToLine, ArrowUpFromLine, Copy, Download, Eye, EyeOff, Globe, History, KeyRound, LoaderCircle, RefreshCw, Smartphone } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useI18n } from "@/i18n/client";
import { cx, formatMoney } from "@/lib/format";
import { gameLinks, type GameLink } from "@/lib/game-links";
import { popup } from "@/lib/popup";
import { useSiteInfo } from "@/lib/site-info";
import { sessionEnded, setMember, useAppState } from "@/lib/store";
import { MIN_MOVE_BAHT, TRANSFER_GAME_NAME, TRANSFER_LOGO, wholeBaht, type TransferGameId } from "@/lib/transfer-games";
import { useUI } from "@/lib/ui";
import { showWalletTab, walletHref } from "@/lib/wallet-tabs";
import {
  transferBalancesAction,
  transferMoveAction,
  transferOpenAction,
  transferPasswordAction,
  transferResetPasswordAction,
  type Result,
  type TransferBalance,
} from "@/server/actions";
import { Sheet } from "./sheet";
import { Credits } from "@/components/credits";

const baht = (satang: number) => formatMoney(satang / 100, satang % 100 === 0 ? 0 : 2);
/** Credits as the game's app shows them: 1234 hundredths → "12.34". */
const credits = (hundredths: number) => (hundredths / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const QUICK = [100, 300, 500, 1000];
/** A round icon-only button, as the sheets' close button. */
const ICON_BUTTON = "grid size-11 shrink-0 place-items-center rounded-full text-mist transition-colors hover:bg-velvet-800 hover:text-cream disabled:opacity-55";
const NOTICE = "rounded-2xl bg-velvet-950 px-3 py-3 text-center text-mist";

/**
 * Pussy888 or 918Kiss for one member: the account they sign in to the game's app with, their credit there
 * beside the main balance, moving money in and out, and the app downloads. These games keep their own
 * wallet (unlike the site's games, which play with the main balance), so money is moved by hand here.
 *
 * A game staff took off the site (not live) still opens for a member who has an account in it, so credit
 * left there can come out; nothing new goes in.
 */
export function TransferSheet() {
  const { sheet, closeSheet, transferGame: game, transferDirection, transferSession, openAuth } = useUI();
  const { member } = useAppState();
  const site = useSiteInfo();
  const { t, href } = useI18n();
  const titleId = useId();
  // The password of an account opened just now, shown at once so the member can sign in to the app.
  const [opened, setOpened] = useState<{ session: number; password: string } | null>(null);
  const name = TRANSFER_GAME_NAME[game];
  const logo = TRANSFER_LOGO[game];
  const info = site?.transferGames[game];
  const live = info?.live ?? false;
  const state = member?.transfer.games.find((g) => g.product === game) ?? null;
  return (
    <Sheet
      open={sheet === "transfer"}
      onClose={closeSheet}
      title={name}
      titleId={titleId}
      hero={<Image src={logo.src} alt="" width={logo.width} height={logo.height} sizes="12rem" className="mx-auto h-auto w-48 drop-shadow-[0_0.5rem_1rem_oklch(0.05_0.02_var(--velvet-h)/0.6)]" />}
    >
      {!live && !state?.account ? (
        <p className={NOTICE}>{t("{game} ยังไม่เปิดให้บริการ", { game: name })}</p>
      ) : !member ? (
        <div className="flex flex-col gap-3 text-center">
          <p className="text-mist text-pretty">{t("เข้าสู่ระบบเพื่อเปิดบัญชี {game} และโยกเงินเข้าเล่นได้ทันที", { game: name })}</p>
          <button type="button" className="btn btn-lg btn-ruby w-full" onClick={() => openAuth("login")}>
            {t("เข้าสู่ระบบ")}
          </button>
          <button type="button" className="btn btn-outline w-full" onClick={() => openAuth("register")}>
            {t("สมัครสมาชิก")}
          </button>
        </div>
      ) : !state?.ready ? (
        <p className={NOTICE}>{t("{game} ยังไม่เปิดให้บริการ", { game: name })}</p>
      ) : !state.account ? (
        <OpenAccount game={game} rate={info?.rate ?? 10} onOpened={(password) => setOpened({ session: transferSession, password })} />
      ) : (
        <>
          <GameAccount
            key={`${game}-${transferSession}`}
            game={game}
            live={live}
            startOut={transferDirection === "out"}
            rate={info?.rate ?? 10}
            username={state.account.username}
            disabled={state.account.status !== "active"}
            firstPassword={opened?.session === transferSession ? opened.password : null}
          />
          {/* Every move in and out, on the wallet page's history (its game moves) */}
          <Link
            href={href(walletHref("history", "game"))}
            onClick={() => {
              closeSheet();
              showWalletTab("history", "game");
            }}
            className="mt-4 flex min-h-11 items-center justify-center gap-1.5 text-sm font-semibold text-gold-300 underline decoration-gold-600 underline-offset-4 hover:text-gold-200"
          >
            <History className="size-4" aria-hidden />
            {t("ดูประวัติการโยกเงิน")}
          </Link>
        </>
      )}
    </Sheet>
  );
}

/** A refusal: signed out elsewhere gets its own notice; anything else says what could not be done. */
function useFailed() {
  const { t } = useI18n();
  return (r: Extract<Result, { ok: false }>, title: string) => {
    if (r.login) void sessionEnded();
    else popup.error({ title, message: t(r.message, r.vars) });
  };
}

function OpenAccount({ game, rate, onOpened }: { game: TransferGameId; rate: number; onOpened: (password: string) => void }) {
  const { t } = useI18n();
  const failed = useFailed();
  const [busy, setBusy] = useState(false);
  const name = TRANSFER_GAME_NAME[game];
  async function create() {
    setBusy(true);
    try {
      const r = await transferOpenAction(game);
      if (!r.ok) return failed(r, t("เปิดบัญชีไม่สำเร็จ"));
      if (r.data.password) onOpened(r.data.password);
      if (r.member) setMember(r.member);
      toast.success(t(r.message ?? "เปิดบัญชี {game} แล้ว", r.vars));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex list-disc flex-col gap-1.5 rounded-2xl bg-velvet-950 py-3 pr-4 pl-8 text-sm text-mist marker:text-gold-400">
        <li>{t("เปิดบัญชีฟรีในปุ่มเดียว ได้ยูสเซอร์และรหัสผ่านสำหรับเข้าแอป {game} ทันที", { game: name })}</li>
        <li>{t("โยกเงินจากกระเป๋าหลักเข้าเกมส์ และโยกกลับได้ตลอดเวลา")}</li>
        <li>{t("{rate} เครดิต = 1 เครดิตในเกมส์", { rate })}</li>
      </ul>
      <button type="button" disabled={busy} onClick={create} className="btn btn-lg btn-ruby w-full">
        {busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <KeyRound className="size-5" aria-hidden />}
        {t("เปิดบัญชี {game}", { game: name })}
      </button>
    </div>
  );
}

function GameAccount({
  game,
  live,
  startOut,
  rate,
  username,
  disabled,
  firstPassword,
}: {
  game: TransferGameId;
  /** Off: staff took the game off the site, so money only comes out */
  live: boolean;
  /** Opened to take money out (from the withdraw screen) */
  startOut: boolean;
  rate: number;
  username: string;
  disabled: boolean;
  firstPassword: string | null;
}) {
  const { t } = useI18n();
  const site = useSiteInfo();
  const { member } = useAppState();
  const failed = useFailed();
  const name = TRANSFER_GAME_NAME[game];
  const [balance, setBalance] = useState<TransferBalance | null>(null);
  const [loading, setLoading] = useState(true);
  const [password, setPassword] = useState<string | null>(firstPassword);
  const [shown, setShown] = useState(firstPassword !== null);
  const [busy, setBusy] = useState<"show" | "reset" | "move" | null>(null);
  const [direction, setDirection] = useState<"in" | "out">(live && !startOut ? "in" : "out");
  const [amount, setAmount] = useState("");
  const amountId = useId();
  const links = site?.transferGames[game];
  const counted = links?.counted ?? false;

  // The credit in the game, read live from it: when the sheet opens, after a move, and on asking (`reads`).
  const [reads, setReads] = useState(0);
  useEffect(() => {
    let alive = true;
    transferBalancesAction()
      .then((r) => {
        if (alive && r.ok) setBalance(r.data.games.find((g) => g.product === game) ?? null);
      })
      .catch(() => {
        if (alive) setBalance(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [game, reads]);
  const refresh = () => {
    setLoading(true);
    setReads((n) => n + 1);
  };

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("คัดลอก{what}แล้ว", { what: t(what) }));
    } catch {
      toast.error(t("คัดลอกไม่สำเร็จ"));
    }
  }
  async function reveal() {
    if (password) return setShown((s) => !s);
    setBusy("show");
    try {
      const r = await transferPasswordAction(game);
      if (!r.ok) return failed(r, t("ดูรหัสผ่านไม่ได้"));
      setPassword(r.data.password);
      setShown(true);
    } finally {
      setBusy(null);
    }
  }
  async function reset() {
    const ok = window.confirm(t("ตั้งรหัสผ่าน {game} ใหม่? รหัสเดิมจะเข้าแอปไม่ได้อีก", { game: name }));
    if (!ok) return;
    setBusy("reset");
    try {
      const r = await transferResetPasswordAction(game);
      if (!r.ok) return failed(r, t("ตั้งรหัสใหม่ไม่สำเร็จ"));
      setPassword(r.data.password);
      setShown(true);
      toast.success(t(r.message ?? "ตั้งรหัสผ่านใหม่แล้ว", r.vars));
    } finally {
      setBusy(null);
    }
  }

  const main = member?.siteBalance ?? 0;
  const inGame = balance?.ok ? balance.balance : 0;
  // What the chosen direction can move: the main balance going in, the game's credit coming out (whole baht).
  const room = direction === "in" ? wholeBaht(main) : wholeBaht(inGame);
  const typed = Number(amount || 0);
  const amountError =
    amount === "" ? null : typed < MIN_MOVE_BAHT ? t("ขั้นต่ำ {min} เครดิต", { min: MIN_MOVE_BAHT }) : typed > room ? (direction === "in" ? t("ยอดเงินในกระเป๋าหลักไม่พอ") : t("เครดิตใน {game} ไม่พอ", { game: name })) : null;

  async function move(all = false) {
    if (busy || (!all && (amount === "" || amountError))) return;
    setBusy("move");
    try {
      const r = await transferMoveAction({ product: game, direction, amount: all ? "all" : typed });
      if (!r.ok) return failed(r, direction === "in" ? t("โยกเงินเข้าไม่สำเร็จ") : t("โยกเงินออกไม่สำเร็จ"));
      if (r.member) setMember(r.member);
      setAmount("");
      if (r.data.status === "unknown") popup.info({ title: t("กำลังตรวจผล"), message: t(r.message ?? "", r.vars) });
      else toast.success(t(r.message ?? "", r.vars));
    } finally {
      setBusy(null);
      refresh();
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* The sign-in for the game's app */}
      <section aria-label={t("บัญชีเข้าแอป {game}", { game: name })} className="rounded-2xl bg-velvet-950 p-3">
        <p className="mb-2 text-sm font-semibold text-cream">{t("บัญชีเข้าแอป {game}", { game: name })}</p>
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-mist">{t("ยูสเซอร์")}</dt>
            <dd className="flex items-center gap-1">
              <span className="font-semibold text-cream tabular-nums">{username}</span>
              <button type="button" className={ICON_BUTTON} onClick={() => copy(username, "ยูสเซอร์")} aria-label={t("คัดลอกยูสเซอร์")}>
                <Copy className="size-4" aria-hidden />
              </button>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-mist">{t("รหัสผ่าน")}</dt>
            <dd className="flex items-center gap-1">
              <span className="font-semibold text-cream tabular-nums">{shown && password ? password : "••••••••"}</span>
              <button type="button" className={ICON_BUTTON} disabled={busy !== null} onClick={reveal} aria-label={shown ? t("ซ่อนรหัสผ่าน") : t("แสดงรหัสผ่าน")}>
                {busy === "show" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : shown ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
              {password ? (
                <button type="button" className={ICON_BUTTON} onClick={() => copy(password, "รหัสผ่าน")} aria-label={t("คัดลอกรหัสผ่าน")}>
                  <Copy className="size-4" aria-hidden />
                </button>
              ) : null}
            </dd>
          </div>
        </dl>
        <button type="button" disabled={busy !== null} onClick={reset} className="mt-2 inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-gold-300 underline-offset-4 hover:underline">
          {busy === "reset" ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <KeyRound className="size-3.5" aria-hidden />}
          {t("ตั้งรหัสผ่านใหม่")}
        </button>
      </section>

      {disabled ? (
        <p className="rounded-2xl border border-coral/60 bg-velvet-950 px-3 py-2.5 text-sm text-coral">{t("บัญชี {game} ของคุณถูกระงับ กรุณาติดต่อแอดมิน", { game: name })}</p>
      ) : !live ? (
        <p className="rounded-2xl border border-gold-700 bg-velvet-950 px-3 py-2.5 text-sm text-mist">{t("{game} ปิดรับโยกเงินเข้าชั่วคราว โยกเครดิตออกได้ตามปกติ", { game: name })}</p>
      ) : null}

      {/* The two wallets side by side */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-velvet-950 p-3">
          <p className="text-xs text-mist">{t("กระเป๋าหลัก")}</p>
          <p className="mt-1 text-lg font-semibold text-cream">
            <Credits text={baht(main)} />
          </p>
        </div>
        <div className="rounded-2xl bg-velvet-950 p-3">
          <p className="flex items-center justify-between text-xs text-mist">
            {t("ใน {game}", { game: name })}
            <button type="button" onClick={refresh} disabled={loading} className={cx(ICON_BUTTON, "-my-3 -mr-3")} aria-label={t("อัปเดตยอด")}>
              <RefreshCw className={cx("size-3.5", loading && "animate-spin")} aria-hidden />
            </button>
          </p>
          {balance?.ok ? (
            <>
              <p className="mt-1 text-lg font-semibold text-gold-300">
                <Credits text={baht(balance.balance)} />
              </p>
              <p className="text-xs text-dust tabular-nums">{t("{n} เครดิต", { n: credits(balance.credits) })}</p>
            </>
          ) : (
            <p className="mt-1 text-sm text-dust">{loading ? t("กำลังโหลด…") : t("อ่านยอดไม่ได้ ลองใหม่")}</p>
          )}
        </div>
      </div>
      {member && member.transfer.inFlight > 0 ? (
        <p role="status" className="-mt-2 flex items-center gap-2 text-sm text-mist">
          <LoaderCircle className="size-4 shrink-0 animate-spin text-gold-400" aria-hidden />
          {t("{amount} เครดิต กำลังโยกเข้าเกมส์ รอตรวจผลสักครู่", { amount: baht(member.transfer.inFlight) })}
        </p>
      ) : null}
      {balance?.ok && balance.inGame ? <p className="-mt-2 text-sm text-coral">{t("คุณกำลังเล่นอยู่ใน {game} ออกจากเกมส์ก่อนโยกเงินออก", { game: name })}</p> : null}

      {/* Moving money */}
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void move();
        }}
        className="flex flex-col gap-3"
      >
        <div role="tablist" aria-label={t("ทิศทางการโยกเงิน")} className="grid grid-cols-2 gap-1.5 rounded-lg border border-velvet-700 bg-velvet-950 p-1.5">
          {(["in", "out"] as const).map((d) => (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={direction === d}
              disabled={d === "in" && !live}
              onClick={() => {
                setDirection(d);
                setAmount("");
              }}
              // Drawn as the lobby's game button when chosen (.game-tab, from aria-selected)
              className="game-tab flex min-h-12 items-center justify-center gap-2 rounded-md font-display text-base font-semibold"
            >
              {d === "in" ? <ArrowDownToLine className="size-4" aria-hidden /> : <ArrowUpFromLine className="size-4" aria-hidden />}
              {d === "in" ? t("โยกเข้าเกมส์") : t("โยกออกจากเกมส์")}
            </button>
          ))}
        </div>
        <label className="block" htmlFor={amountId}>
          <span className="mb-1.5 block text-[0.9375rem] font-medium text-cream">
            {direction === "in" ? t("จำนวนที่โยกเข้า {game} (เครดิต)", { game: name }) : t("จำนวนที่โยกออกจาก {game} (เครดิต)", { game: name })}
          </span>
          <input
            id={amountId}
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 7))}
            placeholder={t("ขั้นต่ำ {min} เครดิต", { min: MIN_MOVE_BAHT })}
            aria-invalid={amountError ? true : undefined}
            className="field-input text-lg tabular-nums"
          />
          {amountError ? <span className="mt-1.5 block text-sm text-coral">{amountError}</span> : null}
        </label>
        {room >= MIN_MOVE_BAHT || (direction === "out" && inGame > 0) ? (
          <div className="grid grid-cols-4 gap-2">
            {QUICK.filter((q) => q <= room).map((q) => (
              <button key={q} type="button" onClick={() => setAmount(String(q))} className={cx("btn min-h-11 px-0 text-sm", amount === String(q) ? "btn-gold" : "btn-outline")}>
                {q.toLocaleString("en-US")}
              </button>
            ))}
            {/* Everything: the main balance in whole baht going in; going out, the whole credit, satang and all. */}
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => (direction === "out" ? void move(true) : setAmount(String(room)))}
              className={cx("btn col-span-4 min-h-11 text-sm", direction === "in" && amount === String(room) ? "btn-gold" : "btn-outline")}
            >
              {direction === "out" ? t("โยกออกทั้งหมด {amount} เครดิต", { amount: baht(inGame) }) : t("ทั้งหมด {amount} เครดิต", { amount: room.toLocaleString("en-US") })}
            </button>
          </div>
        ) : null}
        <button type="submit" disabled={busy !== null || disabled || amount === "" || !!amountError} className="btn btn-lg btn-ruby w-full">
          {busy === "move" ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : direction === "in" ? <ArrowDownToLine className="size-5" aria-hidden /> : <ArrowUpFromLine className="size-5" aria-hidden />}
          {direction === "in" ? t("โยกเงินเข้า {game}", { game: name }) : t("โยกเงินเข้ากระเป๋าหลัก")}
        </button>
      </form>

      {/* The ways in: playing on the web (every phone), then the app */}
      {links ? <GameWays ways={gameLinks(links)} /> : null}

      <ul className="flex flex-col gap-1 text-xs text-dust">
        <li>{t("{rate} เครดิต = 1 เครดิตในเกมส์ เครดิตใน {game} ใช้เล่นในแอป {game} เท่านั้น", { game: name, rate })}</li>
        <li>{t("ถอนเงิน: โยกเครดิตออกมาที่กระเป๋าหลักก่อน แล้วถอนจากกระเป๋าหลัก")}</li>
        {counted ? (
          <li>{t("ยอดเล่นใน {game} นับเป็นเทิร์นโบนัสและยอดสะสมด้วย อัปเดตทุก 5 นาที", { game: name })}</li>
        ) : member && member.turnoverRequired > 0 ? (
          <li className="text-coral">{t("ยอดเล่นใน {game} ไม่นับเป็นเทิร์นโบนัส เทิร์นที่ค้างอยู่ต้องทำในค่ายเกมส์บนเว็บ", { game: name })}</li>
        ) : null}
      </ul>
    </div>
  );
}

const WAY_WORDS: Record<GameLink["kind"], string> = {
  web: "เล่นผ่านเว็บ",
  app: "ดาวน์โหลดแอป",
  android: "ดาวน์โหลดแอป Android",
  ios: "เล่นเลยบน iPhone",
};

/** A game's ways in as buttons: the web one spans its row, and so does a download left alone in the next. */
function GameWays({ ways }: { ways: GameLink[] }) {
  const { t } = useI18n();
  if (ways.length === 0) return null;
  const downloads = ways.filter((w) => w.kind !== "web").length;
  return (
    <div className="grid grid-cols-2 gap-2">
      {ways.map((w) => (
        <a key={w.kind} href={w.href} target="_blank" rel="noopener noreferrer" className={cx("btn btn-outline min-h-11 text-sm", (w.kind === "web" || downloads === 1) && "col-span-2")}>
          {w.kind === "web" ? <Globe className="size-4" aria-hidden /> : w.kind === "ios" ? <Smartphone className="size-4" aria-hidden /> : <Download className="size-4" aria-hidden />}
          {t(WAY_WORDS[w.kind])}
        </a>
      ))}
    </div>
  );
}
