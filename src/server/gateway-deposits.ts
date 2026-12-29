import "server-only";
import { centsOfUnits, isWholeCents } from "@/lib/credits";
import { uuidv7 } from "@/lib/uuid";
import { q, q1, run, tolerateMissingColumn, tolerateMissingTable, tx, withLock } from "@/server/db";
import { numberRequest } from "@/server/request-refs";
import { depositHoldFail, fail, promotionProblem, type Fail } from "@/server/finance";
import { BLOCKED_MESSAGE, memberBlocked } from "@/server/blocklist";
import { gatewayById, gatewaysForMember, type Gateway } from "@/server/payments/gateways";
import { memberChannels, siteAccountOf, type GatewayChannel, type MemberChannel } from "@/server/payments/channels";
import { providerOf, type CreateOutcome, type Payin, type Provider } from "@/server/payments/providers";
import { closeEnough } from "@/server/payments/rules";
import { imageSrc } from "@/lib/media-ref";
import { getSettings } from "@/server/settings";

/**
 * Deposits through a payment gateway (QR). The member pays on the gateway's own page from their own
 * bank account; the gateway tells us by callback (stored by app/api/payments) and the back office's
 * scheduler asks the gateway itself before it credits anything. This file never credits money.
 */

/** expiry until the gateway gives its own (about 10 minutes after the payin opens) */
const OPEN_FOR = 15 * 60_000;

/** Stored units as the dollars they make: "12.50". */
const usd = (units: number) => (centsOfUnits(units) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Ok = { ok: true; id: number; payUrl: string };

type OpenRow = {
  id: number;
  amount: number;
  gateway_id: number;
  gateway_ref: string;
  gateway_txn_id: string | null;
  pay_url: string | null;
  expires_at: number;
};

type Payer = { phone: string | null; bank_code: string | null; bank_account: string | null; bank_name: string | null };
/** the member's own bank account, which the money must come from */
type PayerAccount = { bank_code: string; bank_account: string; bank_name: string };

/**
 * What a member may deposit through this gateway (satang): the range staff set on it, else the
 * provider's own (ZeroGatePay: 50 to 45,000 baht). Bank-transfer limits do not apply here.
 */
/**
 * What a member may pay through the gateway, in satang: the site's deposit range (the back office's settings page),
 * narrowed by the gateway's own range where staff set one, and never outside what the provider takes.
 */
function limitsOf(gw: Gateway, provider: Provider, site: { depositMin: number; depositMax: number }) {
  const min = Math.max(site.depositMin, gw.min > 0 ? gw.min : 0, provider.limits.min);
  const max = Math.min(site.depositMax > 0 ? site.depositMax : Infinity, gw.max > 0 ? gw.max : Infinity, provider.limits.max);
  return { min, max: Math.max(min, max) };
}

/** Of the site bank accounts the gateway's accounts pay into, those in use: switched on and not removed. */
async function siteAccountsOn(channels: GatewayChannel[]): Promise<number[]> {
  const linked = [...new Set(channels.flatMap((c) => (c.bankAccountId === null ? [] : [c.bankAccountId])))];
  if (linked.length === 0) return [];
  const rows = await q<{ id: number }>("SELECT id FROM bank_accounts WHERE id IN (?) AND active = 1 AND archived_at IS NULL", linked);
  return rows.map((r) => Number(r.id));
}

/**
 * The gateway this member pays through (first choice), when there is one they may use, with the banks they can pick.
 * One whose channels staff set (abateleg's ABA and Woori accounts) is usable only while one of them is shown, ready,
 * and paying into no site bank account or one in use.
 */
async function gatewayFor(phone: string | null): Promise<{ gw: Gateway; provider: Provider; channels: MemberChannel[] } | null> {
  const gw = (await tolerateMissingTable(() => gatewaysForMember(phone), []))[0];
  const provider = gw ? providerOf(gw.provider) : null;
  if (!gw?.creds || !provider) return null;
  const channels = memberChannels(gw.channels, await siteAccountsOn(gw.channels));
  if (gw.channels.length > 0 && channels.length === 0) return null;
  return { gw, provider, channels };
}

/** A gateway's logo for the screen: the one staff uploaded, else the provider's own (public/gateways). */
export function gatewayLogoSrc(provider: Provider | null, logo: string | null): string | null {
  return imageSrc(logo, 96) ?? (provider ? `/gateways/${provider.logo}` : null);
}

/**
 * The provider's name drawn as a picture (zerogatepayKH), for where there is room: in light ink, for the site's dark
 * ground; null when it has none (its dark-ink picture would vanish on it).
 */
export const gatewayWordmarkSrc = (provider: Provider | null): string | null => (provider?.wordmarkOnDark ? `/gateways/${provider.wordmarkOnDark}` : null);

/** The logo of the gateway a deposit was made through (it may not be the one offered now). */
export async function gatewayLogoOf(gatewayId: number): Promise<string | null> {
  const gw = await tolerateMissingTable(() => gatewayById(gatewayId), null);
  return gw ? gatewayLogoSrc(providerOf(gw.provider), gw.logo) : null;
}

export type DepositOptions = {
  /**
   * limits in satang; logo: what the QR choice shows; wordmark: the gateway's name as a picture, under the form;
   * channels: the banks members pick between (ABA, Woori)
   */
  gateway: { min: number; max: number; logo: string | null; wordmark: string | null; channels: { bank: string }[] } | null;
  /** the bank of the site's account members transfer to (its logo marks the bank-transfer choice) */
  bank: { code: string } | null;
};

/** How this member can deposit: through the gateway (KHQR by zerogatepayKH) only; no bank transfer with a slip. */
export async function depositOptions(_userId: number, phone: string | null): Promise<DepositOptions> {
  const found = await gatewayFor(phone);
  const bank = null;
  return {
    gateway: found
      ? {
          ...limitsOf(found.gw, found.provider, (await getSettings()).wallet),
          logo: gatewayLogoSrc(found.provider, found.gw.logo),
          wordmark: gatewayWordmarkSrc(found.provider),
          channels: found.channels.map((c) => ({ bank: c.bank })),
        }
      : null,
    bank,
  };
}

/** The payin's reference at the gateway (merchant_ref_id): a UUID version 7, time first; unique in the deposits table too. */
const newRef = (now: number) => uuidv7(now);

const openDeposit = (userId: number) =>
  q1<OpenRow>(
    "SELECT id, amount, gateway_id, gateway_ref, gateway_txn_id, pay_url, expires_at FROM deposits WHERE user_id = ? AND method = 'gateway' AND status = 'awaiting' ORDER BY id DESC LIMIT 1",
    userId,
  );

/** What the member reads when the gateway refuses outright (its code decides). */
function refusal(code: string): Fail {
  // abateleg's codes (payments/abateleg.ts)
  if (code === "no_free_amount" || code === "invalid_request") return fail("ยอดนี้ฝากไม่ได้ในตอนนี้ ลองยอดอื่น");
  if (code === "rate_limited") return fail("ทำรายการถี่เกินไป รอสักครู่แล้วลองใหม่");
  if (code === "too_many_pending") return fail("มีรายการชำระเงินค้างอยู่ ชำระให้เสร็จหรือรอ 10 นาทีแล้วลองใหม่");
  return fail("ฝากเงินไม่ได้ชั่วคราว ลองใหม่อีกครั้ง หรือติดต่อแอดมิน");
}

const SLOW = "หน้าชำระเงินตอบช้า กดชำระเงินอีกครั้ง";

/** Point the deposit at an open payin (pay page and the gateway's expiry). */
async function attach(depositId: number, payin: Payin, now: number, gw: Gateway): Promise<Ok | Fail> {
  if (!payin.payUrl) return fail(SLOW);
  await run(
    "UPDATE deposits SET status = 'awaiting', note = NULL, gateway_txn_id = ?, gateway_status = ?, pay_url = ?, expires_at = ?, gateway_checked_at = ? WHERE id = ?",
    payin.txnId,
    payin.status.slice(0, 20),
    payin.payUrl,
    payin.expiresAt ?? now + OPEN_FOR,
    now,
    depositId,
  );
  // The QR asks a few cents less than the member typed (the gateway keeps open amounts unique): that is what they
  // pay, so that is the deposit, here and in the back office; what they typed stays beside it, only to be shown.
  if (payin.payAmount) {
    const row = await q1<{ amount: number }>("SELECT amount FROM deposits WHERE id = ?", depositId);
    const typed = Number(row?.amount ?? 0);
    await tolerateMissingColumn(
      () => run("UPDATE deposits SET requested_amount = COALESCE(requested_amount, amount), pay_amount = ? WHERE id = ?", payin.payAmount, depositId),
      undefined,
    );
    if (payin.payAmount !== typed && closeEnough(typed, payin.payAmount)) {
      await run("UPDATE deposits SET amount = ? WHERE id = ? AND status = 'awaiting'", payin.payAmount, depositId);
    }
  }
  // The bank the payment goes to (ABA, Woori), and the site bank account staff linked to that account of the
  // gateway's: crediting the deposit adds to that account's balance (the back office's approveDeposit).
  if (payin.account) {
    const site = siteAccountOf(gw.channels, payin.account.id);
    await tolerateMissingColumn(
      () =>
        run(
          "UPDATE deposits SET gateway_channel = COALESCE(gateway_channel, ?), bank_account_id = COALESCE(bank_account_id, ?) WHERE id = ?",
          payin.account!.bank.slice(0, 20),
          site,
          depositId,
        ),
      undefined,
    );
  }
  return { ok: true, id: depositId, payUrl: payin.payUrl };
}

/**
 * Act on the gateway's answer to a create. `fresh`: the row was made for this attempt, so a refusal
 * removes it; an older row is closed instead.
 */
async function settleCreate(userId: number, gw: Gateway, row: { id: number; fresh: boolean }, r: CreateOutcome, now: number): Promise<Ok | Fail> {
  if (r.ok) return attach(row.id, r.payin, now, gw);
  if (r.reason === "active") {
    // The payer already has an open payin. Ours (an earlier deposit, maybe cancelled here): carry on with it.
    const mine = await q1<{ id: number }>(
      "SELECT id FROM deposits WHERE user_id = ? AND method = 'gateway' AND gateway_id = ? AND (gateway_txn_id = ? OR gateway_ref = ?) AND status IN ('awaiting','expired') ORDER BY id DESC LIMIT 1",
      userId,
      gw.id,
      r.payin.txnId,
      r.payin.ref,
    );
    if (mine && mine.id !== row.id) await drop(row, "มีรายการชำระเงินเดิมค้างอยู่");
    if (mine && r.payin.state === "open") return attach(mine.id, r.payin, now, gw);
    if (!mine) await drop(row, "มีรายการชำระเงินอื่นค้างอยู่");
    return fail("มีรายการชำระเงินค้างอยู่ ชำระให้เสร็จหรือรอ 10 นาทีแล้วลองใหม่");
  }
  if (r.reason === "rejected") {
    console.warn(`[payments] gateway ${gw.id} refused deposit ${row.id}: ${r.code} ${r.message}`);
    await drop(row, `ระบบชำระเงินไม่รับ (${r.code})`);
    return refusal(r.code);
  }
  // No clear answer: the row stays (the back office looks it up by reference); the next tap asks again.
  console.warn(`[payments] gateway ${gw.id} gave no answer for deposit ${row.id}: ${r.code} ${r.message}`);
  return fail(SLOW);
}

/** A row nobody can pay: removed when it was made just now, otherwise closed. */
async function drop(row: { id: number; fresh: boolean }, note: string) {
  if (row.fresh) await run("DELETE FROM deposits WHERE id = ? AND status = 'awaiting' AND gateway_txn_id IS NULL", row.id);
  else await run("UPDATE deposits SET status = 'expired', note = ? WHERE id = ? AND status = 'awaiting'", note.slice(0, 255), row.id);
}

/** The open deposit again: its pay page, or (when the create had no clear answer) ask the gateway, then send the same reference again. */
async function resume(userId: number, d: OpenRow, payer: PayerAccount, returnUrl: string | null, now: number): Promise<Ok | Fail> {
  if (d.pay_url && Number(d.expires_at) > now) return { ok: true, id: d.id, payUrl: d.pay_url };
  const gw = await gatewayById(d.gateway_id);
  const provider = gw ? providerOf(gw.provider) : null;
  if (!gw?.creds || !provider) return fail("ตอนนี้ฝากผ่าน QR ไม่ได้ ใช้การโอนผ่านบัญชีธนาคารแทน");
  const found = await provider.getPayin(gw.creds, { txnId: d.gateway_txn_id, ref: d.gateway_ref });
  if (!found.ok) return fail(SLOW);
  if (found.payin) {
    if (found.payin.state === "open") return attach(d.id, found.payin, now, gw);
    // Already over (paid, expired, …): the back office settles it within a minute.
    await run("UPDATE deposits SET gateway_checked_at = NULL WHERE id = ?", d.id);
    return fail("รายการนี้ปิดแล้ว ยอดเงินจะอัปเดตในอีกสักครู่");
  }
  const again = await provider.createPayin(gw.creds, {
    ref: d.gateway_ref,
    amount: Number(d.amount),
    payer: { bankCode: payer.bank_code, account: payer.bank_account, name: payer.bank_name },
    customerKey: `pm-${userId}`,
    returnUrl,
  });
  return settleCreate(userId, gw, { id: d.id, fresh: false }, again, now);
}

/**
 * Start (or carry on with) a QR deposit and return the gateway's pay page. One at a time per member:
 * a second tap while the first is still talking to the gateway is turned away.
 */
export async function createGatewayDeposit(
  userId: number,
  amount: number,
  promotionId: number | null,
  returnUrl: string | null,
  channel: string | null = null,
  now = Date.now(),
): Promise<Ok | Fail> {
  const locked = await withLock(`wmg-gateway-deposit:${userId}`, async (): Promise<Ok | Fail> => {
    const user = await q1<Payer & { status: string }>("SELECT phone, status, bank_code, bank_account, bank_name FROM users WHERE id = ? AND role = 'member'", userId);
    if (!user || user.status !== "active") return fail("บัญชีของคุณใช้งานไม่ได้ในตอนนี้ กรุณาติดต่อแอดมิน");
    const { phone, bank_code, bank_account, bank_name } = user;
    if (!bank_code || !bank_account || !bank_name) return fail("เพิ่มบัญชีธนาคารของคุณก่อน ฝากได้จากบัญชีนั้นเท่านั้น");
    if (await memberBlocked(userId)) return fail(BLOCKED_MESSAGE);
    const payer: PayerAccount = { bank_code, bank_account, bank_name };

    let open = await openDeposit(userId);
    if (open?.pay_url && Number(open.expires_at) <= now) {
      // Its time is up: close it here (a payment verified late is still credited) and start a new one.
      await run("UPDATE deposits SET status = 'expired', note = 'หมดเวลาชำระ', gateway_checked_at = NULL WHERE id = ? AND status = 'awaiting'", open.id);
      open = undefined;
    }
    if (open) return resume(userId, open, payer, returnUrl, now);
    // A bonus's turnover still owed under the credit guard's condition: no new deposit (finance.ts depositHoldFail).
    const hold = await depositHoldFail(userId);
    if (hold) return hold;

    const found = await gatewayFor(phone);
    if (!found) return fail("ตอนนี้ยังฝากเงินไม่ได้ กรุณาติดต่อแอดมิน");
    const { gw, provider, channels } = found;
    if (!provider.platformOf(bank_code)) return fail("ธนาคารของคุณยังฝากผ่าน QR ไม่ได้ ใช้การโอนผ่านบัญชีธนาคารแทน");
    const limits = limitsOf(gw, provider, (await getSettings()).wallet);
    if (!isWholeCents(amount) || amount <= 0) return fail("กรอกจำนวนเงินเป็นดอลลาร์ ทศนิยมไม่เกิน 2 ตำแหน่ง");
    if (!provider.amountOk(amount)) return fail("ยอดนี้ฝากไม่ได้ในตอนนี้ ลองยอดอื่น");
    if (amount < limits.min) return fail("ฝากขั้นต่ำ ${amount}", { amount: usd(limits.min) });
    if (amount > limits.max) return fail("ฝากได้สูงสุด ${amount} ต่อครั้ง", { amount: usd(limits.max) });
    if (promotionId !== null) {
      const problem = await promotionProblem(userId, promotionId, amount);
      if (problem) return problem;
    }
    // A gateway with several banks (abateleg: ABA, Woori): the payment goes to the bank the member chose.
    const chosen = channels.length === 0 ? null : (channels.find((c) => c.bank === channel) ?? (channels.length === 1 && !channel ? channels[0] : null));
    if (channels.length > 0 && !chosen) return fail("เลือกธนาคารที่จะโอนเข้าก่อน");

    // The row exists before any money can move; no transaction is held while the gateway answers.
    const ref = newRef(now);
    const id = await tx(async () => {
      // One open deposit at a time: a bank transfer still waiting is replaced, as a new deposit always does.
      await run("UPDATE deposits SET status = 'expired', note = 'สร้างรายการใหม่แทน' WHERE user_id = ? AND status = 'awaiting'", userId);
      const made = (
        await run(
          `INSERT INTO deposits (user_id, amount, promotion_id, status, method, gateway_id, gateway_ref, created_at, expires_at, gateway_checked_at)
           VALUES (?, ?, ?, 'awaiting', 'gateway', ?, ?, ?, ?, ?)`,
          userId,
          amount,
          promotionId,
          gw.id,
          ref,
          now,
          now + OPEN_FOR,
          now,
        )
      ).lastId;
      // Its number is the reference the gateway knows it by.
      await numberRequest("DP", made, now, ref);
      // What the member typed (migration 41): shown to staff, and a promotion is judged on it (payments/rules askedAmount);
      // the QR's amount is what is credited.
      await tolerateMissingColumn(() => run("UPDATE deposits SET requested_amount = amount WHERE id = ?", made), undefined);
      return made;
    });
    const r = await provider.createPayin(gw.creds!, {
      ref,
      amount,
      payer: { bankCode: bank_code, account: bank_account, name: bank_name },
      customerKey: `pm-${userId}`,
      returnUrl,
      accountIds: chosen?.accountIds,
    });
    return settleCreate(userId, gw, { id: Number(id), fresh: true }, r, now);
  });
  return locked.ran ? locked.value : fail("กำลังสร้างรายการ รอสักครู่");
}

/**
 * Cancel a QR deposit that is not paid. Null when the deposit is not a gateway one (the caller
 * cancels it the bank-transfer way). A payin the gateway says can no longer be cancelled stays open.
 */
export async function cancelGatewayDeposit(userId: number, depositId: number, now = Date.now()): Promise<{ ok: true } | Fail | null> {
  // Before the back office's migration 17 there is no method column: nothing here is a gateway deposit.
  const d = await tolerateMissingColumn(
    () =>
      q1<{ id: number; method: string; status: string; gateway_id: number | null; gateway_txn_id: string | null; expires_at: number }>(
        "SELECT id, method, status, gateway_id, gateway_txn_id, expires_at FROM deposits WHERE id = ? AND user_id = ?",
        depositId,
        userId,
      ),
    undefined,
  );
  if (!d || d.method !== "gateway") return null;
  if (d.status !== "awaiting") return { ok: true };
  if (d.gateway_txn_id && d.gateway_id) {
    const gw = await gatewayById(d.gateway_id);
    const provider = gw ? providerOf(gw.provider) : null;
    if (gw?.creds && provider) {
      const r = await provider.cancelPayin(gw.creds, d.gateway_txn_id);
      if (!r.ok && r.final) {
        await run("UPDATE deposits SET gateway_checked_at = NULL WHERE id = ?", d.id);
        return fail("รายการนี้ชำระแล้วหรือกำลังตรวจสอบ จึงยกเลิกไม่ได้ ยอดเงินจะอัปเดตให้อัตโนมัติ");
      }
      if (!r.ok && Number(d.expires_at) > now) return fail("ยกเลิกไม่สำเร็จ ลองใหม่อีกครั้ง");
    }
  }
  // gateway_checked_at NULL: the back office looks once more (a payment already on its way is still credited).
  await run("UPDATE deposits SET status = 'expired', note = 'ยกเลิกโดยสมาชิก', gateway_checked_at = NULL WHERE id = ? AND status = 'awaiting'", d.id);
  return { ok: true };
}

/** Where a deposit stands, for the screen to follow a payment in progress. */
export async function depositStatus(userId: number, depositId: number): Promise<string | null> {
  const d = await q1<{ status: string }>("SELECT status FROM deposits WHERE id = ? AND user_id = ?", depositId, userId);
  return d?.status ?? null;
}
