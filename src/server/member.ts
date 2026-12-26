import "server-only";
import { bkkDay } from "@/lib/promo-rules";
import { welcomeState, type WelcomeState } from "@/server/welcome";
import { TRANSFER_GAME_IDS, type TransferGameId } from "@/lib/transfer-games";
import { transferReady } from "@/server/transfer-api";
import { q, q1, tolerateMissingColumn, tolerateMissingTable } from "@/server/db";
import { checkinDay, checkinMissing, checkinSince, liveMissions, tournamentWeek } from "@/server/rules/activities";
import { maskAccount } from "@/server/rules/banks";
import { dayKey, dayStartMs } from "@/server/rules/time";
import { getSettings } from "@/server/settings";
import { pointsOf } from "@/server/points";
import { levelOf } from "@/server/levels";
import { depositOptions, gatewayLogoOf, type DepositOptions } from "@/server/gateway-deposits";
import { memberNumbersQuery } from "@/server/member-numbers";
import { guardState, readGuard, sourceOn } from "@/server/rules/credit-guard";
import { withdrawalCap } from "@/server/finance";
import { noteOf } from "@/server/history";

/** What the member's screens show, in satang unless named otherwise. Sent to the browser as JSON. */
export interface MemberState {
  id: number;
  phone: string;
  name: string;
  /** the main balance: what the member deposits into, withdraws from and plays games with (AMB seamless) */
  siteBalance: number;
  cashback: number;
  affiliate: number;
  turnoverRequired: number;
  points: number;
  refCode: string;
  invited: number;
  /** referral commission credited this calendar month */
  commissionMonth: number;
  /** all bets ever (settled), summed from the games' transactions */
  totalBets: number;
  /** VIP level: index into SiteInfo.levels.tiers; null while levels are switched off */
  level: number | null;
  bank: { code: string; account: string; name: string } | null;
  /** staff signed the member up with a password the member is to replace with their own */
  mustChangePassword: boolean;
  checkin: { claimedToday: boolean; day: number; streak: number; missing: number };
  wheel: { spinsToday: number };
  shop: { mineToday: number; deposited: number };
  pendingDeposit: {
    id: number;
    amount: number;
    expiresAt: number;
    status: "awaiting" | "pending";
    hasSlip: boolean;
    bank: { bank: string; account: string; name: string } | null;
    /** "gateway": paid on the payment gateway's page (payUrl), credited automatically */
    method: "bank" | "gateway";
    payUrl: string | null;
    /** the gateway's logo (gateway deposits) */
    logo: string | null;
    /** a bank transfer credited by itself from the bank's LINE notification (the exact amount is enough, no slip) */
    auto: boolean;
  } | null;
  /** how this member can deposit now */
  depositOptions: DepositOptions;
  /** while turnover is owed: the latest bonuses with play conditions (what it comes from) */
  turnoverFrom: { kind: string; note: string | null; amount: number; at: number }[];
  /** withdrawals waiting for staff or a payment gateway */
  withdrawalsPending: number;
  /** deposits and withdrawals staff decided in the last 3 days (the screen tells the member once) */
  recentReviews: { id: string; kind: "deposit" | "withdraw"; status: string; amount: number; note: string | null; at: number }[];
  withdrawalsToday: number;
  /** daily missions today: what the missions measure, and the ids already claimed */
  missions: { deposited: number; bets: number; claimed: string[] };
  /** the weekly tournament: the member's wagers this week */
  tournament: { bets: number };
  /** when the member's last deposit was credited (null: never), for the promotions for members coming back */
  lastDepositAt: number | null;
  /** the member's birthday ("YYYY-MM-DD") and when it was entered; null: none yet (or before the back office's migration 35) */
  birthday: { date: string; setAt: number | null } | null;
  /** Bangkok days with a credited deposit in the last 31 days, for a deposit streak (lib/promo-rules) */
  depositDays: string[];
  /** when the member last made a deposit that took each promotion (by id), for birthday and streak promotions */
  promoClaims: Record<number, number>;
  /** the welcome missions while open to the member and not claimed (server/welcome); null otherwise */
  welcome: WelcomeState | null;
  /**
   * Pussy888 and 918Kiss (their own wallets): each product the site offers, with the member's account when
   * there is one (the credit in it is read live, transferBalancesAction), and money taken from the main
   * balance for a game that the game has not confirmed yet.
   */
  transfer: TransferState;
  /**
   * The credit guard (server/credit-guard): its line (satang), the condition the member is under while their main
   * balance alone keeps them under it (null: none, or they may be free; "เติมเครดิต" decides, the games' credit
   * counted), and the credit held for them (deposits, prizes) with the turnover it brings along.
   */
  guard: {
    line: number;
    condition: { source: string; note: string | null; noteVars?: Record<string, string>; since: number | null } | null;
    held: number;
    heldTurnover: number;
    /** the withdrawal cap (อั้นถอน) of the condition the member is under: the cap and what may still be withdrawn (stored units) */
    cap: { total: number; left: number } | null;
    /** the line a member's credit must be under to take a deposit promotion (the guard and its promotion source on); null: none */
    promoLine: number | null;
  };
}

/** The member's guard columns (none before the back office's migration 39). */
async function guardOf(userId: number, balance: number, turnover: number, inFlight: number, stored: unknown): Promise<MemberState["guard"]> {
  const g = readGuard(stored);
  const row = await tolerateMissingColumn(
    () =>
      q1<{ condition_source: string | null; condition_note: string | null; condition_since: number | null; held_balance: number; held_turnover: number }>(
        "SELECT condition_source, condition_note, condition_since, held_balance, held_turnover FROM users WHERE id = ?",
        userId,
      ),
    undefined,
  );
  const promoLine = sourceOn(g, "promotion") ? g.threshold : null;
  if (!row) return { line: g.threshold, condition: null, held: 0, heldTurnover: 0, cap: null, promoLine };
  // A condition with a withdrawal cap is never ended by turnover done (server/rules/credit-guard): judged as the
  // server judges it, so the cap and what a withdrawal would cut show (none before the back office's migration 42).
  const capRow = await tolerateMissingColumn(() => q1<{ condition_cap: number | null }>("SELECT condition_cap FROM users WHERE id = ?", userId), undefined);
  const capped = capRow?.condition_cap !== null && capRow?.condition_cap !== undefined;
  const state = guardState(g, { source: row.condition_source, credit: balance + inFlight, turnover, capped });
  const limit = state.bound && row.condition_source && capped ? await withdrawalCap(userId, g, balance + inFlight) : null;
  return {
    line: g.threshold,
    condition:
      state.bound && row.condition_source
        ? { source: row.condition_source, ...noteOf(row.condition_note), since: row.condition_since === null ? null : Number(row.condition_since) }
        : null,
    held: Number(row.held_balance),
    heldTurnover: Number(row.held_turnover),
    cap: limit ? { total: limit.cap, left: limit.room } : null,
    promoLine,
  };
}

export type TransferState = {
  games: { product: TransferGameId; ready: boolean; account: { username: string; status: "active" | "disabled" } | null }[];
  inFlight: number;
};

type PendingRow = {
  id: number;
  amount: number;
  expires_at: number;
  status: "awaiting" | "pending";
  slip: string | null;
  to_bank: string | null;
  method?: string;
  pay_url?: string | null;
  gateway_id?: number | null;
  bank_account_id?: number | null;
};

/** Whether the account a bank deposit goes to is credited automatically from its bank's LINE notifications (migration 19). */
const autoMatched = (accountId: number | null | undefined) =>
  accountId
    ? tolerateMissingColumn(
        async () => {
          // All columns: auto_credit (the back office's on/off switch, its migration 29) may not be there yet.
          const row = await q1<{ auto_credit?: number }>("SELECT * FROM bank_accounts WHERE id = ? AND notify_source IS NOT NULL AND notify_mid IS NOT NULL AND archived_at IS NULL", accountId);
          return !!row && Number(row.auto_credit ?? 1) === 1;
        },
        false,
      )
    : Promise.resolve(false);

/** The member's open deposit; before the back office's migration 17 there are no gateway columns to read. */
function pendingOf(userId: number) {
  const where = "FROM deposits WHERE user_id = ? AND status IN ('awaiting','pending') ORDER BY id DESC LIMIT 1";
  return q1<PendingRow>(`SELECT id, amount, expires_at, status, slip, to_bank, bank_account_id, method, pay_url, gateway_id ${where}`, userId).catch((error: { errno?: number }) =>
    error?.errno === 1054 ? q1<PendingRow>(`SELECT id, amount, expires_at, status, slip, to_bank, bank_account_id ${where}`, userId) : Promise.reject(error),
  );
}

/**
 * What the member still waits on staff for: pending withdrawals and the status of their open deposit (the
 * same reads as the member state). Two small queries, for screens that check every few seconds and read
 * the whole state only when this changes.
 */
export async function reviewWait(userId: number) {
  const [withdrawals, deposit] = await Promise.all([
    q1<{ n: number }>("SELECT COUNT(*) AS n FROM withdrawals WHERE user_id = ? AND status = 'pending'", userId),
    q1<{ status: string }>("SELECT status FROM deposits WHERE user_id = ? AND status IN ('awaiting','pending') ORDER BY id DESC LIMIT 1", userId),
  ]);
  return { withdrawalsPending: Number(withdrawals?.n ?? 0), depositStatus: deposit?.status ?? null };
}

export async function memberState(userId: number): Promise<MemberState | null> {
  const u = await q1<{
    id: number;
    phone: string | null;
    name: string;
    balance: number;
    cashback_balance: number;
    affiliate_balance: number;
    turnover_required: number;
    ref_code: string;
    bank_code: string | null;
    bank_account: string | null;
    bank_name: string | null;
    status: string;
    created_at: number;
    must_change_password: number;
  }>(
    `SELECT id, phone, name, balance, cashback_balance, affiliate_balance, turnover_required, ref_code, bank_code, bank_account, bank_name, status, created_at,
            must_change_password
     FROM users WHERE id = ? AND role = 'member'`,
    userId,
  );
  if (!u || u.status !== "active") return null;
  const now = Date.now();
  const today = dayKey(now);
  const todayStart = dayStartMs(today);
  const monthStart = dayStartMs(`${today.slice(0, 8)}01`);
  const { activities, guard: guardSettings } = await getSettings();
  const since = now - 3 * 24 * 60 * 60_000;
  // Everything that does not wait on something else, at once; the counts and sums are one query (member-numbers).
  const week = tournamentWeek(now);
  const numbers = memberNumbersQuery(userId, {
    today,
    todayStart,
    monthStart,
    weekFrom: week.key,
    weekTo: week.last,
    checkinSince: checkinSince(now, activities.checkin.withinDays || 1),
    shopSince: checkinSince(now, activities.shop.withinDays || 1),
  });
  const missionsOn = liveMissions(activities).length > 0;
  const [points, counted, lastCheckin, pending, options, turnoverFrom, reviewed, missionsClaimed, transfer, promos] = await Promise.all([
    pointsOf(userId),
    q1<Record<string, unknown>>(numbers.sql, ...numbers.params).then(numbers.read),
    q1<{ day_key: string; streak_day: number }>("SELECT day_key, streak_day FROM member_checkins WHERE user_id = ? ORDER BY day_key DESC LIMIT 1", userId),
    pendingOf(userId),
    depositOptions(userId, u.phone),
    Number(u.turnover_required) > 0
      ? q<{ type: string; note: string | null; amount: number; created_at: number }>(
          "SELECT type, note, amount, created_at FROM transactions WHERE user_id = ? AND wallet = 'balance' AND type IN ('bonus','game','level_bonus') AND amount > 0 ORDER BY id DESC LIMIT 3",
          userId,
        )
      : Promise.resolve([]),
    q<{ id: number; kind: "deposit" | "withdraw"; status: string; amount: number; note: string | null; at: number }>(
      // QR deposits are announced by the deposit screen itself, so only bank transfers here.
      `SELECT id, 'deposit' AS kind, status, amount, note, reviewed_at AS at FROM deposits
         WHERE user_id = ? AND status IN ('approved','rejected') AND reviewed_at >= ? AND reviewed_by IS NOT NULL
       UNION ALL
       SELECT id, 'withdraw' AS kind, status, amount, note, reviewed_at AS at FROM withdrawals
         WHERE user_id = ? AND status IN ('approved','rejected') AND reviewed_at >= ?
       ORDER BY at DESC LIMIT 10`,
      userId,
      since,
      userId,
      since,
    ),
    // Before the back office's migration 21 there is no table yet: nothing claimed.
    missionsOn
      ? tolerateMissingTable(() => q<{ mission_id: string }>("SELECT mission_id FROM member_missions WHERE user_id = ? AND day_key = ?", userId, today), [])
      : Promise.resolve([]),
    transferStateOf(userId),
    promoFactsOf(userId, now),
  ]);
  const [welcome, guard] = await Promise.all([
    welcomeState(userId, Number(u.created_at), activities.welcome, now),
    guardOf(userId, Number(u.balance), Number(u.turnover_required), transfer.inFlight, guardSettings),
  ]);
  const [level, pendingLogo, pendingAuto] = await Promise.all([
    levelOf(userId, activities.levels, counted.bets),
    pending?.method === "gateway" && pending.gateway_id ? gatewayLogoOf(Number(pending.gateway_id)) : Promise.resolve(null),
    pending && pending.method !== "gateway" ? autoMatched(pending.bank_account_id) : Promise.resolve(false),
  ]);
  const streak = checkinDay(lastCheckin ? { dayKey: lastCheckin.day_key, streakDay: Number(lastCheckin.streak_day) } : null, today);
  const parseBank = (s: string | null) => {
    try {
      return s ? (JSON.parse(s) as { bank: string; account: string; name: string }) : null;
    } catch {
      return null;
    }
  };
  return {
    id: u.id,
    phone: u.phone ?? "",
    name: u.name,
    mustChangePassword: !!Number(u.must_change_password),
    siteBalance: Number(u.balance),
    cashback: Number(u.cashback_balance),
    affiliate: Number(u.affiliate_balance),
    turnoverRequired: Number(u.turnover_required),
    points,
    refCode: u.ref_code,
    invited: counted.invited,
    commissionMonth: counted.commission,
    totalBets: counted.bets,
    level: level?.index ?? null,
    bank: u.bank_code && u.bank_account && u.bank_name ? { code: u.bank_code, account: maskAccount(u.bank_account), name: u.bank_name } : null,
    checkin: {
      claimedToday: streak.claimed,
      day: streak.day,
      streak: streak.claimed ? streak.day : streak.day - 1,
      missing: checkinMissing(activities.checkin, counted.checkinDeposits),
    },
    wheel: { spinsToday: counted.spins },
    shop: { mineToday: counted.redeemed, deposited: counted.shopDeposits },
    pendingDeposit: pending
      ? {
          id: pending.id,
          amount: Number(pending.amount),
          expiresAt: Number(pending.expires_at),
          status: pending.status,
          hasSlip: !!pending.slip,
          bank: parseBank(pending.to_bank),
          method: pending.method === "gateway" ? ("gateway" as const) : ("bank" as const),
          payUrl: pending.pay_url?.startsWith("https://") ? pending.pay_url : null,
          logo: pendingLogo,
          auto: pendingAuto,
        }
      : null,
    depositOptions: options,
    turnoverFrom: turnoverFrom.map((r) => ({ kind: r.type, note: r.note, amount: Number(r.amount), at: Number(r.created_at) })),
    withdrawalsPending: counted.withdrawalsPending,
    recentReviews: reviewed.map((r) => ({ id: `${r.kind}-${r.id}`, kind: r.kind, status: r.status, amount: Number(r.amount), note: r.note, at: Number(r.at) })),
    withdrawalsToday: counted.withdrawalsToday,
    missions: { deposited: counted.depositedToday, bets: counted.betsToday, claimed: missionsClaimed.map((r) => r.mission_id) },
    tournament: { bets: counted.betsWeek },
    lastDepositAt: counted.lastDeposit > 0 ? counted.lastDeposit : null,
    ...promos,
    welcome,
    transfer,
    guard,
  };
}

/**
 * What birthday and streak promotions need to know about the member (lib/promo-rules): their birthday, the days
 * with a credited deposit lately, and when they last took each promotion. Before the back office's migration 35
 * there is no birthday to read.
 */
async function promoFactsOf(userId: number, now: number): Promise<Pick<MemberState, "birthday" | "depositDays" | "promoClaims">> {
  const [birthday, days, claims] = await Promise.all([
    tolerateMissingColumn(
      () => q1<{ birth_date: string | null; birth_date_set_at: number | null }>("SELECT birth_date, birth_date_set_at FROM users WHERE id = ?", userId),
      undefined,
    ),
    q<{ created_at: number }>("SELECT created_at FROM deposits WHERE user_id = ? AND status = 'approved' AND created_at >= ?", userId, now - 31 * 86_400_000),
    q<{ promotion_id: number; at: number | null }>(
      "SELECT c.promotion_id, MAX(d.created_at) AS at FROM promotion_claims c JOIN deposits d ON d.id = c.deposit_id WHERE c.user_id = ? GROUP BY c.promotion_id",
      userId,
    ),
  ]);
  return {
    birthday: birthday?.birth_date ? { date: birthday.birth_date, setAt: birthday.birth_date_set_at === null ? null : Number(birthday.birth_date_set_at) } : null,
    depositDays: [...new Set(days.map((d) => bkkDay(Number(d.created_at))))],
    promoClaims: Object.fromEntries(claims.filter((c) => c.at !== null).map((c) => [Number(c.promotion_id), Number(c.at)])),
  };
}

/** The member's Pussy888 and 918Kiss accounts and money on its way to them (none before the back office's migration 33). */
async function transferStateOf(userId: number): Promise<TransferState> {
  type Account = { product: string; username: string; status: "active" | "disabled" };
  const [accounts, inFlight] = await tolerateMissingTable(
    () =>
      Promise.all([
        q<Account>("SELECT product, username, status FROM transfer_accounts WHERE user_id = ?", userId),
        q1<{ s: number | string | null }>("SELECT SUM(amount) AS s FROM transfer_moves WHERE user_id = ? AND status IN ('pending','unknown') AND amount > 0", userId),
      ]),
    [[], undefined] as [Account[], { s: number | string | null } | undefined],
  );
  return {
    games: TRANSFER_GAME_IDS.map((product) => {
      const a = accounts.find((x) => x.product === product);
      return { product, ready: transferReady(product), account: a ? { username: a.username, status: a.status } : null };
    }),
    inFlight: Number(inFlight?.s ?? 0),
  };
}
