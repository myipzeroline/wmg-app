"use server";

import { cookies } from "next/headers";
import { centsOfDollarText, centsOfUnits, formatCredits, unitsOfCents } from "@/lib/credits";
import { authLog, CAMPAIGN_COOKIE, changePassword, checkLogin, createSession, REF_COOKIE, registerMember, revokeSession, tagCampaign } from "@/server/auth";
import { checkIn, claimMission, redeemItem, spinWheel } from "@/server/activities";
import { cancelDeposit, claimReward, confirmDeposit, createDeposit, redeemVoucher, requestWithdrawal, setBankAccount, attachSlip } from "@/server/finance";
import { launchGame } from "@/server/games";
import { isProductId } from "@/lib/game-products";
import { getLobby, getProviderGames, searchLobby, type FoundGame, type LobbyGame, type LobbyProvider } from "@/server/lobby";
import { BLOCKED_MESSAGE, memberBlocked } from "@/server/blocklist";
import { memberState, reviewWait, type MemberState } from "@/server/member";
import { FAVORITES_MAX, myGames, recordPlay, setFavorite } from "@/server/member-games";
import { claimWelcome } from "@/server/welcome";
import { releaseHeld } from "@/server/credit-guard";
import { birthDateOk } from "@/lib/promo-rules";
import { historyPage } from "@/server/history";
import { historyQuery, type HistoryPage } from "@/lib/history";
import { limitLocal, limitShared } from "@/server/ratelimit";
import { clientInfo } from "@/server/request";
import { clearSessionCookie, currentMemberId, sessionToken, setSessionCookie } from "@/server/session";
import { getSettings } from "@/server/settings";
import { saveSlip } from "@/server/uploads";
import { q1, run, tolerateMissingColumn } from "@/server/db";
import { cancelGatewayDeposit, createGatewayDeposit, depositStatus } from "@/server/gateway-deposits";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";
import { cleanSubscription, dropDevice, pushPublicKey, saveDevice } from "@/server/push";
import { SITE } from "@/lib/site";
import { isTransferGameId, MIN_MOVE_BAHT, parseMoveBaht, readTransferGames } from "@/lib/transfer-games";
import { PRODUCT_NAME, type TransferProduct } from "@/server/transfer-api";
import { balancesOf, ensureAccount, moveIn, moveOut, passwordOf, setPassword, type MoveError } from "@/server/transfer-games";
import { cambodianMobile } from "@/lib/phone";
import { getSiteInfo } from "@/server/public";

/**
 * Everything the member site's screens do. Messages are Thai source text with their values; the
 * screen translates them (src/i18n). Every money result carries the member's fresh state.
 * A "use server" file may export only async functions (and types): constants live elsewhere.
 */

export type Result<T = undefined> =
  | ({ ok: true; message?: string; vars?: Record<string, string | number>; member?: MemberState | null } & ([T] extends [undefined] ? { data?: undefined } : { data: T }))
  | { ok: false; message: string; vars?: Record<string, string | number>; login?: boolean; field?: string };

/** A refusal; `field` names the form field it is about, so the screen can show it there too. */
const no = (message: string, vars?: Record<string, string | number>, field?: string): { ok: false; message: string; vars?: Record<string, string | number>; field?: string } => ({
  ok: false,
  message,
  vars,
  field,
});
const signInFirst = { ok: false as const, message: "กรุณาเข้าสู่ระบบก่อน", login: true };

const minutes = (ms: number) => Math.max(1, Math.ceil(ms / 60_000));

/** The member's state after an action. */
async function fresh(userId: number) {
  return memberState(userId);
}

async function member(): Promise<number | null> {
  return currentMemberId();
}

/* ---------- sign-up, sign-in, sign-out ---------- */

/** Sign in on this device (games need nothing more: AMB makes the player on the member's first game). */
async function signIn(userId: number, ip: string | null, userAgent: string | null) {
  const session = await createSession(userId, { ip, userAgent });
  await setSessionCookie(session.token, session.expiresAt);
}

export async function registerAction(input: { phone: string; password: string; referral?: string; source?: number | null }): Promise<Result> {
  const phone = cambodianMobile(input?.phone) ?? "";
  const password = String(input?.password ?? "");
  if (!phone) return no("กรอกเบอร์มือถือกัมพูชา 9–10 หลัก ขึ้นต้นด้วย 0 เช่น 012345678", undefined, "phone");
  if (password.length < 4 || password.length > 64) return no("รหัสผ่านต้องมี 4 ถึง 64 ตัวอักษร", undefined, "password");
  const { site } = await getSettings();
  if (!site.registrationOpen) return no("ปิดรับสมัครสมาชิกชั่วคราว กรุณาติดต่อแอดมิน");
  const client = await clientInfo();
  const limit = await limitShared(`register:${client.ip ?? "unknown"}`, 5, 60 * 60_000);
  if (!limit.ok) return no("สมัครบ่อยเกินไป ลองใหม่ในอีก {n} นาที", { n: minutes(limit.retryAfterMs) });
  const typed = String(input?.referral ?? "").trim().toUpperCase().slice(0, 12);
  // A code the member typed must exist (one from a referral link that no longer does is simply dropped).
  if (typed && !(await q1("SELECT 1 FROM users WHERE ref_code = ? AND role = 'member' AND status = 'active'", typed))) {
    return no("ไม่พบรหัสผู้แนะนำนี้ ตรวจสอบอีกครั้ง หรือเว้นว่างไว้", undefined, "referral");
  }
  const referral = typed || (await cookies()).get(REF_COOKIE)?.value || null;
  // Where they heard of the site: one of the sources staff keep, required while staff ask for one and there are any.
  const sourceId = Number.isInteger(input?.source) && Number(input?.source) > 0 ? Number(input?.source) : null;
  // Only the ids matter here, so any language's list will do: the page's language (next/root-params) can't be read
  // in a server action at all.
  const sources = (await getSiteInfo(DEFAULT_LOCALE))?.sources ?? [];
  if (sourceId !== null && !sources.some((x) => x.id === sourceId)) return no("ตัวเลือกนี้ใช้ไม่ได้แล้ว เลือกอีกครั้ง", undefined, "source");
  if (sourceId === null && site.sourceRequired !== false && sources.length > 0) return no("เลือกว่ารู้จักเราจากที่ไหน", undefined, "source");
  const r = await registerMember({ phone, password, refCode: referral, sourceId });
  if (!r.ok) {
    return r.error === "phoneTaken"
      ? no("เบอร์นี้สมัครแล้ว กรุณาเข้าสู่ระบบ", undefined, "phone")
      : no("ไม่สามารถสมัครด้วยเบอร์นี้ได้ กรุณาติดต่อแอดมิน");
  }
  await authLog("register", r.userId, phone, client);
  // The advert they came by, if they followed a campaign link in the last 30 days (app/c/[code])
  const jar = await cookies();
  const campaign = jar.get(CAMPAIGN_COOKIE)?.value;
  if (campaign) await tagCampaign(r.userId, campaign);
  await signIn(r.userId, client.ip, client.userAgent);
  jar.delete(REF_COOKIE);
  jar.delete(CAMPAIGN_COOKIE);
  return { ok: true, message: "สมัครสมาชิกสำเร็จ", member: await fresh(r.userId) };
}

export async function loginAction(input: { phone: string; password: string }): Promise<Result> {
  const phone = cambodianMobile(input?.phone) ?? "";
  const password = String(input?.password ?? "");
  if (!phone) return no("กรอกเบอร์มือถือกัมพูชา 9–10 หลัก ขึ้นต้นด้วย 0 เช่น 012345678", undefined, "phone");
  if (!password) return no("กรอกรหัสผ่าน", undefined, "password");
  const client = await clientInfo();
  const r = await checkLogin(phone, password, client);
  if (!r.ok) {
    if (r.error === "locked") return no("ใส่รหัสผิดหลายครั้ง ลองใหม่ในอีก {n} นาที", { n: r.minutes });
    if (r.error === "suspended") return no("บัญชีนี้ถูกระงับ กรุณาติดต่อแอดมิน");
    if (r.error === "blocked") return no("บัญชีนี้ใช้งานไม่ได้ กรุณาติดต่อแอดมิน");
    if (r.left === 0) return no("ใส่รหัสผิดหลายครั้ง ลองใหม่ในอีก {n} นาที", { n: 15 }, "password");
    return no("เบอร์มือถือหรือรหัสผ่านไม่ถูกต้อง เหลือโอกาสอีก {n} ครั้ง", { n: r.left }, "password");
  }
  await authLog("login", r.userId, phone, client);
  await signIn(r.userId, client.ip, client.userAgent);
  return { ok: true, message: "เข้าสู่ระบบสำเร็จ", member: await fresh(r.userId) };
}

export async function logoutAction(input: { pushEndpoint?: string } = {}): Promise<Result> {
  const token = await sessionToken();
  const userId = await member();
  // Notifications stop on a device the member signed out of: the next person on it gets none of theirs.
  if (userId && typeof input.pushEndpoint === "string" && input.pushEndpoint) await dropDevice(userId, input.pushEndpoint);
  if (token) await revokeSession(token);
  await clearSessionCookie();
  if (userId) await authLog("logout", userId, null, await clientInfo());
  return { ok: true, member: null };
}

/* ---------- phone notifications ---------- */

/** Turn notifications on for this device: the browser's subscription is kept for the signed-in member. */
export async function savePushAction(input: { subscription: unknown; locale: string }): Promise<Result> {
  const userId = await member();
  if (!userId) return signInFirst;
  if (!pushPublicKey()) return no("ยังเปิดแจ้งเตือนไม่ได้ในตอนนี้");
  if (!limitLocal(`push:${userId}`, 20, 60 * 60_000).ok) return no("ลองบ่อยเกินไป รอสักครู่");
  const sub = cleanSubscription(input.subscription);
  if (!sub) return no("เปิดแจ้งเตือนไม่สำเร็จ ลองใหม่อีกครั้ง");
  const saved = await saveDevice(userId, sub, isLocale(input.locale) ? input.locale : DEFAULT_LOCALE, (await clientInfo()).userAgent);
  return saved ? { ok: true, message: "เปิดแจ้งเตือนแล้ว" } : no("ยังเปิดแจ้งเตือนไม่ได้ในตอนนี้");
}

/** Turn notifications off for this device. */
export async function dropPushAction(endpoint: string): Promise<Result> {
  const userId = await member();
  if (userId && typeof endpoint === "string") await dropDevice(userId, endpoint);
  return { ok: true, message: "ปิดแจ้งเตือนแล้ว" };
}

export async function changePasswordAction(input: { current: string; next: string }): Promise<Result> {
  const userId = await member();
  if (!userId) return signInFirst;
  const next = String(input?.next ?? "");
  if (next.length < 4 || next.length > 64) return no("รหัสผ่านต้องมี 4 ถึง 64 ตัวอักษร");
  if (!limitLocal(`pw:${userId}`, 5, 10 * 60_000).ok) return no("ลองบ่อยเกินไป รอสักครู่");
  const r = await changePassword(userId, String(input?.current ?? ""), next);
  if (!r.ok) return no(r.error === "current" ? "รหัสผ่านปัจจุบันไม่ถูกต้อง" : "รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสเดิม");
  await authLog("password_changed", userId, null, await clientInfo());
  return { ok: true, message: "เปลี่ยนรหัสผ่านแล้ว" };
}

/* ---------- the game lobby ---------- */

/** One provider's games, for the lobby's game sheet (guests browse too). */
export async function lobbyGamesAction(productId: string): Promise<Result<{ games: LobbyGame[] }>> {
  if (!isProductId(productId)) return no("ไม่พบค่ายนี้");
  return { ok: true, data: { games: await getProviderGames(productId) } };
}

/** Providers and games matching what was typed in the lobby's search (guests too). */
export async function searchGamesAction(text: string): Promise<Result<{ providers: LobbyProvider[]; games: FoundGame[] }>> {
  const client = await clientInfo();
  if (!limitLocal(`lobby-search:${client.ip ?? "unknown"}`, 120, 60_000).ok) return no("ค้นหาบ่อยเกินไป รอสักครู่");
  return { ok: true, data: await searchLobby(String(text ?? "").slice(0, 60)) };
}

/**
 * Open a game: AMB SuperAPI answers with the game's address, which the browser opens. The game plays with
 * the member's main balance itself (seamless wallet), so nothing moves first. Only providers members can
 * see, and only games they list.
 */
export async function launchGameAction(input: { productId: string; gameCode: string; lang?: string }): Promise<Result<{ url: string }>> {
  const userId = await member();
  if (!userId) return signInFirst;
  if (!limitLocal(`launch:${userId}`, 20, 60_000).ok) return no("กดเข้าเล่นถี่เกินไป รอสักครู่แล้วลองใหม่");
  const productId = String(input?.productId ?? "");
  const code = String(input?.gameCode ?? "")
    .trim()
    .slice(0, 120);
  if (!isProductId(productId) || !code) return no("ไม่พบเกมส์นี้");
  const provider = (await getLobby()).find((p) => p.id === productId);
  if (!provider) return no("ไม่พบค่ายนี้");
  if (!(await getProviderGames(productId)).some((g) => g.code === code)) return no("ไม่พบเกมส์นี้");
  const user = await q1<{ status: string }>("SELECT status FROM users WHERE id = ?", userId);
  if (user?.status !== "active") return no("บัญชีนี้ยังเข้าเล่นไม่ได้ในตอนนี้ กรุณาติดต่อแอดมิน");
  if (await memberBlocked(userId)) return no(BLOCKED_MESSAGE);
  const client = await clientInfo();
  const lang = isLocale(input?.lang) ? input.lang : DEFAULT_LOCALE;
  const r = await launchGame(userId, productId, code, /Mobi|Android|iPhone|iPad/i.test(client.userAgent ?? ""), lang);
  if (r.ok) {
    // To the front of the member's "played last" on the home page (never in the way of the game itself)
    await recordPlay(userId, productId, code).catch((error) => console.error("[games] recent not saved:", error instanceof Error ? error.message : error));
    return { ok: true, data: { url: r.url } };
  }
  if (r.error === "blocked") return no("บัญชีนี้ยังเข้าเล่นไม่ได้ในตอนนี้ กรุณาติดต่อแอดมิน");
  if (r.error === "notFound") return no("ไม่พบเกมส์นี้");
  return no("เข้าเล่นไม่ได้ในตอนนี้ กรุณาลองใหม่อีกครั้ง");
}

/** The member's own rows on the home page: the games they opened last and their favourites (null: not yet kept). */
export async function myGamesAction(): Promise<Result<{ recent: FoundGame[]; favorites: FoundGame[] } | null>> {
  const userId = await member();
  if (!userId) return signInFirst;
  return { ok: true, data: await myGames(userId) };
}

/** Add a game to the member's favourites, or take it off. */
export async function favoriteGameAction(input: { productId: string; gameCode: string; on: boolean }): Promise<Result<{ on: boolean }>> {
  const userId = await member();
  if (!userId) return signInFirst;
  if (!limitLocal(`favorite:${userId}`, 60, 60_000).ok) return no("กดถี่เกินไป รอสักครู่แล้วลองใหม่");
  const productId = String(input?.productId ?? "");
  const code = String(input?.gameCode ?? "")
    .trim()
    .slice(0, 120);
  const on = input?.on === true;
  if (!isProductId(productId) || !code) return no("ไม่พบเกมส์นี้");
  // Only a game members can open may be marked (taking a mark off always works, even for a game gone since)
  if (on && !(await getProviderGames(productId)).some((g) => g.code === code)) return no("ไม่พบเกมส์นี้");
  const r = await setFavorite(userId, productId, code, on);
  if (!r.ok) return r.error === "full" ? no("เกมส์โปรดเต็มแล้ว ({n} เกมส์) เอาบางเกมส์ออกก่อน", { n: FAVORITES_MAX }) : no("บันทึกเกมส์โปรดไม่ได้ในตอนนี้ ลองใหม่อีกครั้ง");
  return { ok: true, data: { on: r.on } };
}

/* ---------- money ---------- */

export async function setBankAction(input: { bankCode: string; account: string; name: string }): Promise<Result> {
  const userId = await member();
  if (!userId) return signInFirst;
  const r = await setBankAccount(userId, input ?? { bankCode: "", account: "", name: "" });
  if (!r.ok) return r;
  return { ok: true, message: "บันทึกบัญชีรับเงินแล้ว", member: await fresh(userId) };
}

export async function createDepositAction(input: { amount: number; promotionId?: number | null }): Promise<Result> {
  const userId = await member();
  if (!userId) return signInFirst;
  const limit = await limitShared(`deposit:${userId}`, 10, 10 * 60_000);
  if (!limit.ok) return no("สร้างรายการฝากบ่อยเกินไป ลองใหม่ในอีก {n} นาที", { n: minutes(limit.retryAfterMs) });
  const promotionId = Number.isInteger(input?.promotionId) && Number(input.promotionId) > 0 ? Number(input.promotionId) : null;
  // Deposits come through KHQR only (abateleg, matched from the banks' Telegram notices): no slip deposits.
  void createDeposit;
  void promotionId;
  return no("ฝากเงินผ่าน KHQR เท่านั้น");
}

export async function uploadSlipAction(form: FormData): Promise<Result> {
  const userId = await member();
  if (!userId) return signInFirst;
  if (!limitLocal(`slip:${userId}`, 10, 10 * 60_000).ok) return no("อัปโหลดถี่เกินไป รอสักครู่");
  const depositId = Number(form.get("depositId"));
  const file = form.get("slip");
  const saved = await saveSlip(file instanceof File ? file : null, userId);
  if (!saved.ok) {
    const why = { empty: "เลือกรูปสลิปก่อน", tooBig: "ไฟล์รูปต้องไม่เกิน 8 MB", type: "รองรับเฉพาะไฟล์ PNG JPG และ WEBP", corrupt: "อ่านรูปนี้ไม่ได้ ลองถ่ายหรือบันทึกรูปใหม่" }[saved.error];
    return no(why);
  }
  const r = await attachSlip(userId, depositId, saved.name);
  if (!r.ok) return r;
  return { ok: true, message: "แนบสลิปแล้ว", member: await memberState(userId) };
}

export async function confirmDepositAction(depositId: number): Promise<Result> {
  const userId = await member();
  if (!userId) return signInFirst;
  const r = await confirmDeposit(userId, Number(depositId));
  if (!r.ok) return r;
  return { ok: true, message: "แจ้งโอนแล้ว รอเจ้าหน้าที่ตรวจสอบ เครดิตจะเข้าอัตโนมัติเมื่ออนุมัติ", member: await memberState(userId) };
}

export async function cancelDepositAction(depositId: number): Promise<Result> {
  const userId = await member();
  if (!userId) return signInFirst;
  // A QR deposit is cancelled at the payment gateway too; anything else the bank-transfer way.
  const gateway = await cancelGatewayDeposit(userId, Number(depositId));
  if (gateway === null) await cancelDeposit(userId, Number(depositId));
  else if (!gateway.ok) return gateway;
  return { ok: true, message: "ยกเลิกรายการฝากแล้ว", member: await memberState(userId) };
}

/** Where the payment gateway sends the member back to: the wallet's deposit tab, in their language (https only). */
function walletReturnUrl(lang: unknown): string | null {
  const base = SITE.url.replace(/\/+$/, "");
  if (!base.startsWith("https://")) return null;
  const prefix = isLocale(lang) && lang !== DEFAULT_LOCALE ? `/${lang}` : "";
  return `${base}${prefix}/wallet#deposit`;
}

/** Start a QR deposit (or carry on with the open one) and get the payment gateway's page to send the member to. */
export async function createGatewayDepositAction(input: {
  amount: number | string;
  promotionId?: number | null;
  lang?: string;
  /** no longer asked: the conditions are shown on the form (pages from before may still send it) */
  accepted?: boolean;
  /** the bank the member pays into, for a gateway with several (abateleg: "ABA", "WOORI") */
  channel?: string | null;
}): Promise<Result<{ payUrl: string }>> {
  const userId = await member();
  if (!userId) return signInFirst;
  // The gateway's conditions (the locked amount, in time, never twice) are shown on the form; nothing to tick.
  const limit = await limitShared(`gateway-deposit:${userId}`, 8, 60_000);
  if (!limit.ok) return no("ทำรายการถี่เกินไป รอสักครู่แล้วลองใหม่");
  const promotionId = Number.isInteger(input?.promotionId) && Number(input.promotionId) > 0 ? Number(input.promotionId) : null;
  const cents = centsOfDollarText(String(input?.amount ?? ""));
  const channel = typeof input?.channel === "string" && /^[A-Z]{2,20}$/.test(input.channel) ? input.channel : null;
  const r = await createGatewayDeposit(userId, cents === null ? -1 : unitsOfCents(cents), promotionId, walletReturnUrl(input?.lang), channel);
  if (!r.ok) return r;
  return { ok: true, data: { payUrl: r.payUrl }, member: await memberState(userId) };
}

/** While the member waits for staff: what still waits (see reviewWait), so the screen reloads only on a change. */
export async function reviewWaitAction(): Promise<Result<{ withdrawalsPending: number; depositStatus: string | null }>> {
  const userId = await member();
  if (!userId) return signInFirst;
  if (!limitLocal(`review-wait:${userId}`, 12, 60_000).ok) return no("ทำรายการถี่เกินไป รอสักครู่แล้วลองใหม่");
  return { ok: true, data: await reviewWait(userId) };
}

/** The status of one of the member's deposits, for following a QR payment. */
export async function depositStatusAction(depositId: number): Promise<Result<{ status: string }>> {
  const userId = await member();
  if (!userId) return signInFirst;
  if (!limitLocal(`deposit-status:${userId}`, 40, 60_000).ok) return no("ทำรายการถี่เกินไป รอสักครู่แล้วลองใหม่");
  const status = await depositStatus(userId, Number(depositId));
  return status ? { ok: true, data: { status } } : no("ไม่พบรายการฝาก");
}

/**
 * Withdraw everything in the main wallet: the server works the amount out as the request is made (the screen's figure
 * is a preview), within the limits; the rest of a bigger balance waits for the next withdrawal.
 */
export async function withdrawAllAction(): Promise<Result<{ amount: number; capped: "max" | "day" | null; cut: number }>> {
  const userId = await member();
  if (!userId) return signInFirst;
  const limit = await limitShared(`withdraw:${userId}`, 6, 10 * 60_000);
  if (!limit.ok) return no("ส่งคำขอถี่เกินไป ลองใหม่ในอีก {n} นาที", { n: minutes(limit.retryAfterMs) });
  const client = await clientInfo();
  const r = await requestWithdrawal(userId, client.ip);
  if (!r.ok) return r;
  const message =
    r.cut > 0
      ? r.capped
        ? "ส่งคำขอถอน {credits} เครดิต (${amount}) แล้ว ตัดยอดเกินอั้นถอน {cut} เครดิต ยอดที่เหลือถอนได้ครั้งถัดไป"
        : "ส่งคำขอถอน {credits} เครดิต (${amount}) แล้ว ตัดยอดเกินอั้นถอน {cut} เครดิต"
      : r.capped
        ? "ส่งคำขอถอน {credits} เครดิต (${amount}) แล้ว ยอดที่เหลือถอนได้ครั้งถัดไป"
        : "ส่งคำขอถอน {credits} เครดิต (${amount}) แล้ว รอเจ้าหน้าที่โอนเข้าบัญชีของคุณ";
  return {
    ok: true,
    message,
    vars: { credits: formatCredits(r.amount), amount: (centsOfUnits(r.amount) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), cut: formatCredits(r.cut) },
    data: { amount: r.amount, capped: r.capped, cut: r.cut },
    member: await fresh(userId),
  };
}

export async function claimAction(from: "cashback" | "affiliate"): Promise<Result> {
  const userId = await member();
  if (!userId) return signInFirst;
  if (from !== "cashback" && from !== "affiliate") return no("ไม่พบรายการนี้");
  const r = await claimReward(userId, from);
  if (!r.ok) return r;
  const credits = (units: number) => (units / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
  // With a withdrawal cap, the member is told at once what the most they can withdraw now is.
  const message =
    from === "cashback"
      ? r.cap !== null
        ? "รับยอดเงินคืน {amount} เครดิต เป็นเครดิตแล้ว ถอนได้สูงสุด {max} เครดิต"
        : "รับยอดเงินคืน {amount} เครดิต เป็นเครดิตแล้ว"
      : r.cap !== null
        ? "รับค่าแนะนำ {amount} เครดิต เป็นเครดิตแล้ว ถอนได้สูงสุด {max} เครดิต"
        : "รับค่าแนะนำ {amount} เครดิต เป็นเครดิตแล้ว";
  return { ok: true, message, vars: { amount: credits(r.amount), max: r.cap !== null ? credits(r.cap) : "" }, member: await fresh(userId) };
}

/**
 * "เติมเครดิต": the credit held for the member while they were under the credit guard's condition (deposits, prizes)
 * into their main balance, once they are free of it (their credit under the line).
 */
export async function topUpHeldAction(): Promise<Result> {
  const userId = await member();
  if (!userId) return signInFirst;
  if (!limitLocal(`topup:${userId}`, 10, 60_000).ok) return no("ลองบ่อยเกินไป รอสักครู่");
  const r = await releaseHeld(userId);
  const credits = (units: number) => (units / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (!r.ok) {
    // The screen reads the member's state again after a refusal: the card shows where they stand.
    if (r.error === "none") return no("ไม่มีเครดิตรอเติม");
    if (r.credit === null) return no("ตรวจเครดิตในเกม Pussy888 / 918Kiss ไม่ได้ในตอนนี้ ลองใหม่อีกครั้ง");
    return no("ยังเติมไม่ได้ ต้องมีเครดิตเหลือน้อยกว่า {line} เครดิตก่อน (ตอนนี้ {credit} เครดิต)", { line: credits(r.line), credit: credits(r.credit) });
  }
  return { ok: true, message: "เติมเครดิต {amount} เครดิตเข้ายูสแล้ว", vars: { amount: credits(r.amount) }, member: await fresh(userId) };
}

export async function voucherAction(code: string): Promise<Result> {
  const userId = await member();
  if (!userId) return signInFirst;
  const limit = await limitShared(`voucher:${userId}`, 8, 10 * 60_000);
  if (!limit.ok) return no("กรอกคูปองบ่อยเกินไป ลองใหม่ในอีก {n} นาที", { n: minutes(limit.retryAfterMs) });
  const r = await redeemVoucher(userId, String(code ?? "").slice(0, 30));
  if (!r.ok) return r;
  const credits = (units: number) => (units / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
  return {
    ok: true,
    message: r.cap !== null ? "ใช้คูปองแล้ว รับเครดิต {amount} เครดิต ถอนได้สูงสุด {max} เครดิต" : "ใช้คูปองแล้ว รับเครดิต {amount} เครดิต",
    vars: { amount: credits(r.amount), max: r.cap !== null ? credits(r.cap) : "" },
    member: await fresh(userId),
  };
}

/** A page of one of the member's histories (the wallet page's #history); the query is kept to lib/history's lists. */
export async function historyAction(query: unknown): Promise<Result<HistoryPage>> {
  const userId = await member();
  if (!userId) return signInFirst;
  return { ok: true, data: await historyPage(userId, historyQuery(query)) };
}

/* ---------- activities ---------- */

export async function spinAction(): Promise<Result<{ slot: number; prize: number; spinsLeft: number | null }>> {
  const userId = await member();
  if (!userId) return signInFirst;
  if (!limitLocal(`spin:${userId}`, 10, 10_000).ok) return no("หมุนถี่เกินไป รอสักครู่");
  const r = await spinWheel(userId);
  if (!r.ok) return r;
  return { ok: true, data: { slot: r.slot, prize: r.prize, spinsLeft: r.spinsLeft }, member: await fresh(userId) };
}

export async function checkinAction(): Promise<Result<{ day: number; points: number }>> {
  const userId = await member();
  if (!userId) return signInFirst;
  if (!limitLocal(`checkin:${userId}`, 10, 10_000).ok) return no("ลองบ่อยเกินไป รอสักครู่");
  const r = await checkIn(userId);
  if (!r.ok) return r;
  return { ok: true, data: { day: r.day, points: r.points }, member: await memberState(userId) };
}

export async function claimMissionAction(missionId: string): Promise<Result<{ points: number }>> {
  const userId = await member();
  if (!userId) return signInFirst;
  if (!limitLocal(`mission:${userId}`, 10, 10_000).ok) return no("ลองบ่อยเกินไป รอสักครู่");
  const r = await claimMission(userId, String(missionId ?? ""));
  if (!r.ok) return r;
  return { ok: true, data: { points: r.points }, member: await memberState(userId) };
}

/** The welcome missions' reward, once all three are done (server/welcome). */
export async function claimWelcomeAction(): Promise<Result<{ reward: number }>> {
  const userId = await member();
  if (!userId) return signInFirst;
  if (!limitLocal(`welcome:${userId}`, 5, 10_000).ok) return no("ลองบ่อยเกินไป รอสักครู่");
  const r = await claimWelcome(userId);
  if (!r.ok) return r;
  return { ok: true, data: { reward: r.reward }, member: await fresh(userId) };
}

/**
 * The member's birthday, entered once ("YYYY-MM-DD", making them 18 to 100); after that only staff change it. A
 * birthday promotion takes it only once it has been entered 30 days (lib/promo-rules).
 */
export async function setBirthdayAction(input: { date: string }): Promise<Result> {
  const userId = await member();
  if (!userId) return signInFirst;
  if (!limitLocal(`birthday:${userId}`, 5, 60_000).ok) return no("ลองบ่อยเกินไป รอสักครู่");
  const date = String(input?.date ?? "").trim();
  const now = Date.now();
  if (!birthDateOk(date, now)) return no("วันเกิดไม่ถูกต้อง ต้องมีอายุ 18 ปีขึ้นไป", undefined, "birthday");
  const changed = await tolerateMissingColumn(
    async () => (await run("UPDATE users SET birth_date = ?, birth_date_set_at = ? WHERE id = ? AND role = 'member' AND birth_date IS NULL", date, now, userId)).changes,
    -1,
  );
  if (changed === -1) return no("ยังบันทึกวันเกิดไม่ได้ในตอนนี้ กรุณาลองใหม่ภายหลัง");
  if (changed === 0) return no("คุณกรอกวันเกิดไว้แล้ว ถ้าต้องการแก้ กรุณาติดต่อแอดมิน");
  return { ok: true, message: "บันทึกวันเกิดแล้ว", member: await fresh(userId) };
}

export async function redeemAction(itemId: string): Promise<Result<{ credit: number }>> {
  const userId = await member();
  if (!userId) return signInFirst;
  if (!limitLocal(`redeem:${userId}`, 10, 10_000).ok) return no("ลองบ่อยเกินไป รอสักครู่");
  const r = await redeemItem(userId, String(itemId ?? ""));
  if (!r.ok) return r;
  return { ok: true, data: { credit: r.credit }, member: await fresh(userId) };
}

/* ---------- Pussy888 and 918Kiss (their own wallets) ---------- */

/** Why a move did not happen, in the member's words; `{game}` is the product's name. */
const MOVE_REFUSAL: Record<MoveError, string> = {
  off: "{game} ยังไม่เปิดให้บริการ",
  none: "ยังไม่มีบัญชี {game} กดเปิดบัญชีก่อน",
  disabled: "บัญชี {game} ของคุณถูกระงับ กรุณาติดต่อแอดมิน",
  member: "บัญชีของคุณใช้งานไม่ได้ในตอนนี้ กรุณาติดต่อแอดมิน",
  amount: "โยกได้ครั้งละ {min} เครดิตขึ้นไป เป็นจำนวนเต็ม",
  balance: "ยอดเงินในกระเป๋าหลักไม่พอ",
  busy: "มีรายการโยกเงินกำลังทำอยู่ รอสักครู่แล้วลองใหม่",
  open: "มีรายการโยกเงินกำลังทำอยู่ รอสักครู่แล้วลองใหม่",
  inGame: "ออกจากเกมส์ใน {game} ก่อน แล้วค่อยโยกเงินออก",
  insufficient: "เครดิตใน {game} ไม่พอ",
  agent: "{game} ไม่พร้อมรับเงินในตอนนี้ กรุณาติดต่อแอดมิน",
  api: "ทำรายการกับ {game} ไม่สำเร็จ ลองใหม่อีกครั้ง",
};

/** The member and the product asked for, or the refusal to send back. */
async function transferMember(product: unknown): Promise<{ userId: number; product: TransferProduct } | { ok: false; message: string; login?: boolean }> {
  const userId = await member();
  if (!userId) return signInFirst;
  if (!isTransferGameId(product)) return no("ไม่พบเกมส์นี้");
  return { userId, product };
}

/** Whether staff show the game on the site (off: no new accounts and no money in; credit can still come out). */
async function transferShown(product: TransferProduct): Promise<boolean> {
  return readTransferGames((await getSettings()).transferGames)[product].shown;
}

/** Open the member's account on Pussy888 or 918Kiss (the game makes the username; the password is made here). */
export async function transferOpenAction(product: string): Promise<Result<{ username: string; password: string | null }>> {
  const who = await transferMember(product);
  if ("ok" in who) return who;
  if (!limitLocal(`transfer-open:${who.userId}`, 5, 10 * 60_000).ok) return no("ทำรายการถี่เกินไป รอสักครู่แล้วลองใหม่");
  const game = PRODUCT_NAME[who.product];
  if (!(await transferShown(who.product))) return no(MOVE_REFUSAL.off, { game });
  const r = await ensureAccount(who.userId, who.product);
  if (!r.ok) {
    if (r.error === "off") return no(MOVE_REFUSAL.off, { game });
    if (r.error === "member") return no(MOVE_REFUSAL.member);
    if (r.error === "busy") return no(MOVE_REFUSAL.busy);
    console.error(`[transfer] open ${who.product} for ${who.userId}:`, r.message ?? r.error);
    return no("เปิดบัญชี {game} ไม่สำเร็จ ลองใหม่อีกครั้ง", { game });
  }
  // A new account shows its password once, so the member can sign in to the app straight away.
  const password = r.created ? await passwordOf(who.userId, who.product) : null;
  return {
    ok: true,
    message: r.created ? "เปิดบัญชี {game} แล้ว" : "คุณมีบัญชี {game} แล้ว",
    vars: { game },
    data: { username: r.account.username, password },
    member: await fresh(who.userId),
  };
}

/** The password the member signs in to the game's app with. */
export async function transferPasswordAction(product: string): Promise<Result<{ password: string }>> {
  const who = await transferMember(product);
  if ("ok" in who) return who;
  if (!limitLocal(`transfer-pw:${who.userId}`, 20, 10 * 60_000).ok) return no("ทำรายการถี่เกินไป รอสักครู่แล้วลองใหม่");
  const password = await passwordOf(who.userId, who.product);
  if (!password) return no("ดูรหัสผ่านไม่ได้ในตอนนี้ กดตั้งรหัสใหม่ หรือติดต่อแอดมิน");
  return { ok: true, data: { password } };
}

/** A new made-up password for the game's app (when the member lost it or someone saw it). */
export async function transferResetPasswordAction(product: string): Promise<Result<{ password: string }>> {
  const who = await transferMember(product);
  if ("ok" in who) return who;
  if (!limitLocal(`transfer-reset:${who.userId}`, 3, 10 * 60_000).ok) return no("ตั้งรหัสใหม่ถี่เกินไป รอสักครู่แล้วลองใหม่");
  const r = await setPassword(who.userId, who.product);
  const game = PRODUCT_NAME[who.product];
  if (!r.ok) {
    if (r.error === "none") return no(MOVE_REFUSAL.none, { game });
    console.error(`[transfer] reset ${who.product} for ${who.userId}:`, r.message ?? r.error);
    return no("ตั้งรหัสใหม่ไม่สำเร็จ ลองใหม่อีกครั้ง");
  }
  return { ok: true, message: "ตั้งรหัสผ่าน {game} ใหม่แล้ว", vars: { game }, data: { password: r.password } };
}

export type TransferBalance = { product: TransferProduct; ok: boolean; balance: number; credits: number; inGame: boolean };

/** The credit in each of the member's game accounts, read live from the games. */
export async function transferBalancesAction(): Promise<Result<{ games: TransferBalance[] }>> {
  const userId = await member();
  if (!userId) return signInFirst;
  if (!limitLocal(`transfer-balance:${userId}`, 30, 60_000).ok) return no("ทำรายการถี่เกินไป รอสักครู่แล้วลองใหม่");
  const games = (await balancesOf(userId)).map((b) => ({
    product: b.product,
    ok: b.ok,
    balance: b.ok ? b.balance : 0,
    credits: b.ok ? b.credits : 0,
    inGame: b.ok ? b.inGame : false,
  }));
  return { ok: true, data: { games } };
}

/**
 * Move money between the main balance and Pussy888 or 918Kiss: "in" takes it from the main balance, "out"
 * brings credit back to it (a number of baht, or "all"). One move at a time; a move the game has not
 * answered yet is settled by the back office and the balance follows.
 */
export async function transferMoveAction(input: { product: string; direction: "in" | "out"; amount: number | "all" }): Promise<Result<{ status: "done" | "unknown"; amount: number }>> {
  const who = await transferMember(input?.product);
  if ("ok" in who) return who;
  if (input.direction !== "in" && input.direction !== "out") return no("ไม่พบรายการนี้");
  const limit = await limitShared(`transfer-move:${who.userId}`, 20, 10 * 60_000);
  if (!limit.ok) return no("โยกเงินถี่เกินไป ลองใหม่ในอีก {n} นาที", { n: minutes(limit.retryAfterMs) });
  const game = PRODUCT_NAME[who.product];
  if (input.direction === "in" && !(await transferShown(who.product))) return no(MOVE_REFUSAL.off, { game });
  const amount = input.direction === "out" && input.amount === "all" ? "all" : parseMoveBaht(input.amount);
  if (amount === null) return no(MOVE_REFUSAL.amount, { min: MIN_MOVE_BAHT });
  const client = await clientInfo();
  const opts = { reason: "member" as const, ip: client.ip };
  const r = input.direction === "in" ? await moveIn(who.userId, who.product, amount as number, opts) : await moveOut(who.userId, who.product, amount, opts);
  if (!r.ok) {
    if (r.error === "api" || r.error === "agent") console.error(`[transfer] ${input.direction} ${who.product} for ${who.userId}:`, r.error, r.message ?? "");
    return no(MOVE_REFUSAL[r.error], { game, min: MIN_MOVE_BAHT });
  }
  const shown = (r.amount / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const message =
    r.status === "unknown"
      ? "ส่งคำสั่งแล้ว กำลังตรวจผลกับ {game} ยอดจะอัปเดตภายในไม่กี่นาที"
      : input.direction === "in"
        ? "โยก {amount} เครดิต เข้า {game} แล้ว"
        : "โยก {amount} เครดิต จาก {game} เข้ากระเป๋าหลักแล้ว";
  return { ok: true, message, vars: { game, amount: shown }, data: { status: r.status, amount: r.amount }, member: await fresh(who.userId) };
}
