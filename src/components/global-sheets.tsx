"use client";

import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChevronRight,
  CircleAlert,
  CircleHelp,
  Copy,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  LogIn,
  LogOut,
  Send,
  Smartphone,
  Ticket,
  UserPlus,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { popup } from "@/lib/popup";
import { useI18n } from "@/i18n/client";
import { cx, maskPhone } from "@/lib/format";
import { cambodianMobile } from "@/lib/phone";
import { SITE } from "@/lib/site";
import { telegramChatUrl, telegramHandle, useSiteInfo } from "@/lib/site-info";
import { sessionEndTold, setMember, totalBalance, useAppState, type SessionEnd } from "@/lib/store";
import { useUI, type AuthMode } from "@/lib/ui";
import { HISTORY_TAB_INFO, HISTORY_TABS } from "@/lib/history";
import { showWalletTab, walletHref } from "@/lib/wallet-tabs";
import { loginAction, logoutAction, registerAction } from "@/server/actions";
import { leaveDevice } from "@/lib/push";
import { PushSetting } from "./push-setting";
import { BrandMark } from "./brand-mark";
import { Emoji } from "./emoji";
import { GameIcon } from "./game-icon";
import { HOT_QUESTIONS } from "./help/hot";
import { LanguageSheet } from "./language-switcher";
import { Sheet } from "./sheet";
import { useTier } from "@/lib/levels";
import { TierBadge } from "./tier-badge";
import { TransferSheet } from "./transfer-sheet";
import { Credits } from "@/components/credits";

export function GlobalSheets() {
  return (
    <>
      <AuthSheet />
      <ContactSheet />
      <AccountSheet />
      <LanguageSheet />
      <TransferSheet />
      <SessionEndNotice />
    </>
  );
}

/* ---------------------------------------------------------------- Signed out elsewhere */

const SESSION_END: Record<SessionEnd, { title: string; message: string }> = {
  replaced: {
    title: "บัญชีนี้เข้าสู่ระบบจากเครื่องอื่น",
    message: "บัญชีหนึ่งเข้าได้ทีละเครื่อง เครื่องนี้จึงออกจากระบบแล้ว ถ้าไม่ใช่คุณ เข้าสู่ระบบแล้วเปลี่ยนรหัสผ่านทันที",
  },
  revoked: {
    title: "ออกจากระบบแล้ว",
    message: "ข้อมูลบัญชีของคุณมีการเปลี่ยนแปลง กรุณาเข้าสู่ระบบอีกครั้ง หากเข้าไม่ได้ ติดต่อแอดมินได้เลย",
  },
  idle: {
    title: "ออกจากระบบแล้ว",
    message: "ไม่ได้ใช้งานนานเกินไป กรุณาเข้าสู่ระบบอีกครั้ง",
  },
  gone: {
    title: "กรุณาเข้าสู่ระบบอีกครั้ง",
    message: "การเข้าสู่ระบบครั้งก่อนหมดอายุแล้ว เข้าสู่ระบบอีกครั้งเพื่อทำรายการต่อ",
  },
};

/** Tells a member why this device was signed out (once), with the way back in. */
function SessionEndNotice() {
  const { ended } = useAppState();
  const { openAuth } = useUI();
  const { t } = useI18n();
  useEffect(() => {
    if (!ended) return;
    sessionEndTold();
    const said = SESSION_END[ended];
    popup.info({
      mood: "sad",
      title: t(said.title),
      message: t(said.message),
      action: { label: t("เข้าสู่ระบบ"), run: () => openAuth("login") },
    });
  }, [ended, openAuth, t]);
  return null;
}

/* ---------------------------------------------------------------- Auth */

const MODES: Array<{ id: AuthMode; label: string; Icon: typeof LogIn }> = [
  { id: "login", label: "เข้าสู่ระบบ", Icon: LogIn },
  { id: "register", label: "สมัครสมาชิก", Icon: UserPlus },
];

/** The gold glyph at the start of a sign-in field */
const FIELD_ICON = "pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-gold-500";

function AuthSheet() {
  const { sheet, authMode, authSession, authPhone, setAuthMode, closeSheet, openContact } = useUI();
  const { t } = useI18n();
  const titleId = useId();
  const tabsId = useId();
  // The phone number typed in one form, carried to the other ("already registered? sign in"), for this opening only.
  const [carried, setCarried] = useState<{ session: number; phone: string } | null>(null);
  const switchTo = (mode: AuthMode, phone = "") => {
    setCarried(phone ? { session: authSession, phone } : null);
    setAuthMode(mode);
  };
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = (index + 1) % MODES.length;
    switchTo(MODES[next].id);
    tabRefs.current[next]?.focus();
  };

  return (
    <Sheet
      open={sheet === "auth"}
      onClose={closeSheet}
      titleId={titleId}
      title={authMode === "register" ? t("สมัครฟรี บัญชีเดียว เล่นได้ทุกค่าย") : t("ยินดีต้อนรับกลับมา เข้าเล่นต่อได้เลย")}
      // The name at the top of the sheet, the title under it
      hero={
        <span className="drop-shadow-[0_0.5rem_0.75rem_oklch(0.06_0.02_18/0.7)]">
          <BrandMark place="sheet" eager />
        </span>
      }
    >
      <div role="tablist" aria-label={t("เลือกการเข้าใช้งาน")} className="grid grid-cols-2 gap-1.5 rounded-lg border border-velvet-700 bg-velvet-950 p-1.5">
        {MODES.map((mode, i) => {
          const selected = authMode === mode.id;
          const { Icon } = mode;
          return (
            <button
              key={mode.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${tabsId}-${mode.id}`}
              aria-selected={selected}
              aria-controls={`${tabsId}-panel`}
              tabIndex={selected ? 0 : -1}
              onKeyDown={(event) => onTabKeyDown(event, i)}
              onClick={() => switchTo(mode.id)}
              // Drawn as the lobby's game button when chosen (.game-tab, from aria-selected)
              className="game-tab flex min-h-12 items-center justify-center gap-2 rounded-md font-display text-base font-semibold"
            >
              <Icon className="size-[1.125rem]" aria-hidden />
              {t(mode.label)}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-${authMode}`} className="pt-5">
        <AuthForm
          key={`${authMode}-${authSession}`}
          mode={authMode}
          initialPhone={carried?.session === authSession ? carried.phone : authPhone}
          onDone={closeSheet}
          onSwitchMode={switchTo}
          onForgot={openContact}
        />
      </div>
    </Sheet>
  );
}

type Values = { phone: string; password: string; referral: string; source: number | null };
type FieldName = "phone" | "password" | "referral" | "source";

/** Server refusals that come with a way forward in their popup. */
const PHONE_TAKEN = "เบอร์นี้สมัครแล้ว กรุณาเข้าสู่ระบบ";
const NEEDS_ADMIN = new Set(["ใส่รหัสผิดหลายครั้ง ลองใหม่ในอีก {n} นาที", "บัญชีนี้ถูกระงับ กรุณาติดต่อแอดมิน", "ปิดรับสมัครสมาชิกชั่วคราว กรุณาติดต่อแอดมิน", "ไม่สามารถสมัครด้วยเบอร์นี้ได้ กรุณาติดต่อแอดมิน"]);

/** Returns Thai source messages; they are translated where they are shown. */
function validate(mode: AuthMode, values: Values, needSource: boolean) {
  const errors: Partial<Record<FieldName, string>> = {};
  if (mode === "register" && needSource && values.source === null) errors.source = "เลือกว่ารู้จักเราจากที่ไหน";
  if (!values.phone) errors.phone = "กรอกเบอร์มือถือ";
  else if (!cambodianMobile(values.phone)) errors.phone = "กรอกเบอร์มือถือกัมพูชา 9–10 หลัก ขึ้นต้นด้วย 0 เช่น 012345678";
  if (!values.password) errors.password = "กรอกรหัสผ่าน";
  else if (mode === "register" && values.password.length < 4) errors.password = "รหัสผ่านต้องมีอย่างน้อย 4 ตัวอักษร";
  return errors;
}

function AuthForm({
  mode,
  initialPhone,
  onDone,
  onSwitchMode,
  onForgot,
}: {
  mode: AuthMode;
  initialPhone: string;
  onDone: () => void;
  /** to the other form, taking the phone number typed so far */
  onSwitchMode: (mode: AuthMode, phone: string) => void;
  onForgot: () => void;
}) {
  const { t } = useI18n();
  const site = useSiteInfo();
  const brandName = site?.brand.name ?? SITE.name;
  const sources = site?.sources ?? [];
  const needSource = sources.length > 0 && site?.sourceRequired !== false;
  const [values, setValues] = useState<Values>({ phone: initialPhone, password: "", referral: "", source: null });
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  // What the server said about one field (phone already registered, wrong password, unknown referral code), until it changes.
  const [serverError, setServerError] = useState<{ field: FieldName; message: string; vars?: Record<string, string | number> } | null>(null);
  const ids = { phone: useId(), password: useId(), referral: useId(), source: useId() };
  const passwordRef = useRef<HTMLInputElement>(null);

  // A number typed before the sheet opened (the home page's sign-up field): the sheet opens on the password.
  // The dialog moves focus to its first control as it opens, so this waits a frame and takes it back.
  useEffect(() => {
    if (initialPhone === "") return;
    const frame = requestAnimationFrame(() => passwordRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [initialPhone]);

  const errors = validate(mode, values, needSource);
  const errorFor = (field: FieldName) => {
    if (serverError?.field === field) return t(serverError.message, serverError.vars);
    const message = touched[field] || submitted ? errors[field] : undefined;
    return message ? t(message) : undefined;
  };
  const edit = (field: FieldName, patch: Partial<Values>) => {
    setValues((v) => ({ ...v, ...patch }));
    if (serverError?.field === field) setServerError(null);
  };
  const register = mode === "register";

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    const title = register ? t("สมัครสมาชิกไม่สำเร็จ") : t("เข้าสู่ระบบไม่สำเร็จ");
    const focus = (field: FieldName) => () => {
      const input = document.getElementById(ids[field]);
      input?.focus();
      // Typing again replaces what was wrong.
      if (input instanceof HTMLInputElement) input.select();
    };
    const firstInvalid = (["phone", "password", "source"] as const).find((field) => errors[field]);
    if (firstInvalid) {
      // Said in a popup and under the field; closing the popup puts the cursor there.
      popup.error({ title, message: t(errors[firstInvalid]!), onClose: focus(firstInvalid) });
      return;
    }
    setPending(true);
    try {
      const r = register
        ? await registerAction({ phone: values.phone, password: values.password, referral: values.referral, source: values.source })
        : await loginAction({ phone: values.phone, password: values.password });
      if (!r.ok) {
        const field = r.field === "phone" || r.field === "password" || r.field === "referral" || r.field === "source" ? r.field : null;
        // Also kept under its field until it is edited.
        if (field) setServerError({ field, message: r.message, vars: r.vars });
        popup.error({
          title,
          message: t(r.message, r.vars),
          onClose: field ? focus(field) : undefined,
          action:
            r.message === PHONE_TAKEN
              ? { label: t("เข้าสู่ระบบด้วยเบอร์นี้"), run: () => onSwitchMode("login", values.phone) }
              : NEEDS_ADMIN.has(r.message)
                ? { label: t("ติดต่อแอดมิน"), contact: true }
                : null,
        });
        return;
      }
      setMember(r.member);
      onDone();
      if (register) {
        popup.success({
          mood: "happy",
          title: t("ยินดีต้อนรับสู่ {name}", { name: brandName }),
          message: t("บัญชีพร้อมแล้ว เข้าเล่นได้ทุกค่ายทันที"),
          action: { label: t("ฝากเงินเลย"), href: "/wallet" },
        });
      } else if (r.member?.mustChangePassword) {
        // Signed up by staff: their first stop is a password of their own.
        popup.success({
          mood: "happy",
          title: t("เข้าสู่ระบบสำเร็จ"),
          message: t("รหัสผ่านนี้พนักงานตั้งให้ ตั้งรหัสผ่านของคุณเองก่อนเริ่มเล่น"),
          action: { label: t("ตั้งรหัสผ่านใหม่"), href: walletHref("account") },
        });
      } else {
        popup.success({
          mood: "happy",
          title: t("เข้าสู่ระบบสำเร็จ"),
          message: t("ยินดีต้อนรับกลับ ทุกสนามพร้อมแล้ว"),
          action: { label: t("เข้าเล่นเลย"), href: "/#games" },
        });
      }
    } catch {
      toast.error(t("เชื่อมต่อไม่สำเร็จ ลองใหม่อีกครั้ง"));
    } finally {
      setPending(false);
    }
  }

  return (
    <form noValidate onSubmit={onSubmit}>
      <fieldset disabled={pending} className="flex flex-col gap-4">
        <Field id={ids.phone} label={t("เบอร์มือถือ")} error={errorFor("phone")}>
          <div className="relative">
            <Smartphone className={FIELD_ICON} aria-hidden />
            <input
              id={ids.phone}
              name="phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={16}
              placeholder="012345678"
              value={values.phone}
              onChange={(e) => edit("phone", { phone: e.target.value.replace(/\D/g, "").slice(0, 12) })}
              onBlur={() => setTouched((touchedNow) => ({ ...touchedNow, phone: true }))}
              aria-invalid={errorFor("phone") ? true : undefined}
              aria-describedby={errorFor("phone") ? `${ids.phone}-error` : undefined}
              className="field-input field-game pl-12 tabular-nums"
            />
          </div>
        </Field>

        <Field
          id={ids.password}
          label={t("รหัสผ่าน")}
          error={errorFor("password")}
          hint={register ? t("อย่างน้อย 4 ตัวอักษร") : undefined}
        >
          <div className="relative">
            <LockKeyhole className={FIELD_ICON} aria-hidden />
            <input
              ref={passwordRef}
              id={ids.password}
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete={register ? "new-password" : "current-password"}
              // The phone number came along from the other form: the password is what is left to type.
              autoFocus={initialPhone !== ""}
              value={values.password}
              onChange={(e) => edit("password", { password: e.target.value })}
              onBlur={() => setTouched((touchedNow) => ({ ...touchedNow, password: true }))}
              aria-invalid={errorFor("password") ? true : undefined}
              aria-describedby={
                [errorFor("password") && `${ids.password}-error`, register && `${ids.password}-hint`].filter(Boolean).join(" ") ||
                undefined
              }
              className="field-input field-game pr-12 pl-12"
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-pressed={showPassword}
              aria-label={t("แสดงรหัสผ่าน")}
              className="absolute top-1/2 right-0.5 grid size-11 -translate-y-1/2 place-items-center rounded-xl text-mist hover:text-cream"
            >
              {showPassword ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
            </button>
          </div>
        </Field>

        {register ? (
          <Field id={ids.referral} label={t("รหัสผู้แนะนำ (ไม่บังคับ)")} error={errorFor("referral")}>
            <div className="relative">
              <Ticket className={FIELD_ICON} aria-hidden />
              <input
                id={ids.referral}
                name="referral"
                autoComplete="off"
                autoCapitalize="characters"
                maxLength={12}
                placeholder={t("เช่น AB12CD")}
                value={values.referral}
                onChange={(e) => edit("referral", { referral: e.target.value.toUpperCase() })}
                aria-invalid={errorFor("referral") ? true : undefined}
                aria-describedby={errorFor("referral") ? `${ids.referral}-error` : undefined}
                className="field-input field-game pl-12 uppercase"
              />
            </div>
          </Field>
        ) : null}

        {register && sources.length > 0 ? (
          <fieldset aria-describedby={errorFor("source") ? `${ids.source}-error` : undefined}>
            <legend className="mb-1.5 block text-[0.9375rem] font-medium text-cream">
              {needSource ? t("รู้จักเราจากที่ไหน") : t("รู้จักเราจากที่ไหน (ไม่บังคับ)")}
            </legend>
            <div id={ids.source} tabIndex={-1} className="flex flex-wrap gap-2">
              {sources.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={values.source === x.id}
                  onClick={() => edit("source", { source: values.source === x.id ? null : x.id })}
                  className={cx("btn min-h-11 px-4 text-sm", values.source === x.id ? "btn-gold" : "btn-outline")}
                >
                  {x.name}
                </button>
              ))}
            </div>
            <FieldError id={`${ids.source}-error`} message={errorFor("source")} />
          </fieldset>
        ) : null}

        {/* The sheet's one call to action, the main button's orange like the header's sign-up */}
        <span className="relative mt-1 block">
          <button type="submit" className="btn btn-lg btn-ruby gloss w-full font-display">
            {pending ? (
              <>
                <LoaderCircle className="size-5 animate-spin" aria-hidden />
                {register ? t("กำลังสมัคร…") : t("กำลังเข้าสู่ระบบ…")}
              </>
            ) : register ? (
              <>
                <UserPlus className="size-5" aria-hidden />
                {t("สมัครสมาชิก")}
              </>
            ) : (
              <>
                <LogIn className="size-5" aria-hidden />
                {t("เข้าสู่ระบบ")}
              </>
            )}
          </button>
        </span>
      </fieldset>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 text-sm">
        {register ? (
          <button type="button" onClick={() => onSwitchMode("login", values.phone)} className="min-h-11 text-mist hover:text-cream">
            {t("มีบัญชีแล้ว?")} <span className="font-semibold text-gold-300">{t("เข้าสู่ระบบ")}</span>
          </button>
        ) : (
          <>
            <button type="button" onClick={() => onSwitchMode("register", values.phone)} className="min-h-11 text-mist hover:text-cream">
              {t("ยังไม่มีบัญชี?")} <span className="font-semibold text-gold-300">{t("สมัครฟรี")}</span>
            </button>
            <button type="button" onClick={onForgot} className="min-h-11 text-mist underline underline-offset-4 hover:text-cream">
              {t("ลืมรหัสผ่าน")}
            </button>
          </>
        )}
      </div>
    </form>
  );
}

function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[0.9375rem] font-medium text-cream">
        {label}
      </label>
      {children}
      {hint && !error ? (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-dust">
          {hint}
        </p>
      ) : null}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1.5 flex items-start gap-1.5 text-sm text-coral">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      {message}
    </p>
  );
}

/* ---------------------------------------------------------------- Contact */

function ContactSheet() {
  const { sheet, closeSheet } = useUI();
  const { t, href } = useI18n();
  const titleId = useId();
  const hotId = useId();
  const contact = useSiteInfo()?.telegram ?? "";
  const chat = telegramChatUrl(contact);
  const handle = telegramHandle(contact);

  async function copyHandle() {
    try {
      await navigator.clipboard.writeText(handle);
      toast.success(t("คัดลอกชื่อผู้ใช้ Telegram แล้ว"));
    } catch {
      toast.error(t("คัดลอกไม่สำเร็จ"), { description: t("พิมพ์ค้นหา {id} ในแอป Telegram ได้เลย", { id: handle }) });
    }
  }

  return (
    <Sheet open={sheet === "contact"} onClose={closeSheet} titleId={titleId} title={t("ติดต่อแอดมิน")}>
      <div className="flex items-center gap-4">
        <Emoji name="speech-balloon" size={64} className="w-16 shrink-0" />
        <p className="text-mist">{t("แอดมินช่วยเรื่องสมัคร ฝาก-ถอน และเงื่อนไขโปรโมชั่น ตลอด 24 ชั่วโมง")}</p>
      </div>
      {/* The answers members look for most, before they wait for a reply */}
      <nav aria-labelledby={hotId} className="mt-5">
        <p id={hotId} className="text-sm font-semibold text-gold-300">
          {t("คำถามยอดฮิต")}
        </p>
        <ul className="mt-2 divide-y divide-velvet-700 overflow-hidden rounded-2xl border border-velvet-700 bg-velvet-900">
          {HOT_QUESTIONS.map((q) => (
            <li key={q.id}>
              <Link
                href={href(`/help#${q.id}`)}
                onClick={closeSheet}
                className="flex min-h-12 items-center gap-3 px-4 text-[0.9375rem] text-cream transition-colors hover:bg-velvet-850"
              >
                <CircleHelp className="size-4.5 shrink-0 text-gold-400" aria-hidden />
                <span className="flex-1">{t(q.label)}</span>
                <ChevronRight className="size-4 shrink-0 text-dust" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
        <Link href={href("/help")} onClick={closeSheet} className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-gold-300 underline-offset-4 hover:underline">
          {t("ดูคำถามทั้งหมดในศูนย์ช่วยเหลือ")}
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </nav>
      {chat ? (
        <a href={chat} target="_blank" rel="noopener noreferrer" className="btn btn-lg btn-telegram mt-4 w-full">
          <Send className="size-5" aria-hidden />
          {t("แชทกับแอดมินทาง Telegram")}
        </a>
      ) : null}
      {handle ? (
        <button type="button" onClick={copyHandle} className="btn btn-ghost mt-2 w-full text-[0.9375rem]">
          <Copy className="size-4" aria-hidden />
          {t("คัดลอกไอดี {id}", { id: handle })}
        </button>
      ) : null}
    </Sheet>
  );
}

/* ---------------------------------------------------------------- Account */

function AccountSheet() {
  const { sheet, closeSheet } = useUI();
  const { member } = useAppState();
  const tier = useTier(member);
  const { t, href } = useI18n();
  const titleId = useId();
  const [leaving, setLeaving] = useState(false);

  async function signOut() {
    setLeaving(true);
    try {
      await logoutAction({ pushEndpoint: await leaveDevice() });
    } finally {
      setLeaving(false);
    }
    closeSheet();
    setMember(null);
    toast(t("ออกจากระบบแล้ว"), { description: t("แล้วพบกันใหม่ เล่นอย่างมีสติ") });
  }

  return (
    <Sheet open={sheet === "account" && member !== null} onClose={closeSheet} titleId={titleId} title={t("บัญชีของฉัน")}>
      {member ? (
        <>
          <div className="flex items-center gap-3">
            <span className="grid size-14 place-items-center rounded-full bg-velvet-800 text-gold-300 shadow-[inset_0_0_0_1.5px_var(--color-gold-500)]">
              <UserRound className="size-7" aria-hidden />
            </span>
            <div>
              <p className="text-lg font-semibold tabular-nums text-cream">{maskPhone(member.phone)}</p>
              {tier ? (
                <p className="flex items-center gap-1.5 text-sm text-gold-300">
                  <TierBadge level={tier.index} size={18} />
                  {t("สมาชิกระดับ {tier}", { tier: tier.tier.name })}
                </p>
              ) : null}
              <p className="flex items-center gap-1.5 text-sm text-gold-300">
                <GameIcon name="coin" size={18} className="size-[18px]" />
                {t("{n} แต้ม", { n: member.points.toLocaleString("en-US") })}
              </p>
            </div>
          </div>

          <div className="mt-5 border-t border-velvet-700 pt-4">
            <p className="text-sm text-mist">{t("ยอดเงินคงเหลือ")}</p>
            <p className="mt-1 text-[1.75rem] leading-none font-semibold tabular-nums text-cream">
              <Credits units={totalBalance(member)} decimals={2} />
            </p>
          </div>


          <div className="mt-5 grid grid-cols-2 gap-3">
            {/* The hash opens the tab when arriving from another page; the event, when the wallet is already open */}
            <Link
              href={href("/wallet#deposit")}
              onClick={() => {
                closeSheet();
                showWalletTab("deposit");
              }}
              className="btn btn-gold"
            >
              <ArrowDownToLine className="size-5" aria-hidden />
              {t("ฝากเงิน")}
            </Link>
            <Link
              href={href("/wallet#withdraw")}
              onClick={() => {
                closeSheet();
                showWalletTab("withdraw");
              }}
              className="btn btn-outline"
            >
              <ArrowUpFromLine className="size-5" aria-hidden />
              {t("ถอนเงิน")}
            </Link>
          </div>

          {/* The four histories, one tap each (the wallet page's history tab, that list open) */}
          <nav aria-labelledby={`${titleId}-history`} className="mt-5">
            <p id={`${titleId}-history`} className="text-sm font-semibold text-gold-300">
              {t("ประวัติ")}
            </p>
            <ul className="mt-2 grid grid-cols-4 gap-1.5">
              {HISTORY_TABS.map((id) => (
                <li key={id}>
                  <Link
                    href={href(walletHref("history", id))}
                    onClick={() => {
                      closeSheet();
                      showWalletTab("history", id);
                    }}
                    className="flex min-h-[4.25rem] flex-col items-center justify-center gap-1 rounded-2xl border border-velvet-700 bg-velvet-900 px-1 text-center text-[0.75rem] leading-tight font-semibold text-mist transition-colors hover:border-gold-600 hover:text-cream"
                  >
                    <GameIcon name={HISTORY_TAB_INFO[id].icon} size={28} className="size-7" />
                    {t(HISTORY_TAB_INFO[id].label)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <PushSetting className="mt-5" />

          <button type="button" onClick={signOut} disabled={leaving} className={cx("btn btn-ghost mt-3 w-full text-coral!")}>
            {leaving ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <LogOut className="size-5" aria-hidden />}
            {t("ออกจากระบบ")}
          </button>
        </>
      ) : null}
    </Sheet>
  );
}
