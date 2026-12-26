import type { GameIconName } from "@/lib/theme-art";
import type { TransferGameId } from "@/lib/transfer-games";

/**
 * The member's histories on the wallet page (#history): one per kind of money move, read a page at a time,
 * newest first, narrowed by a filter, a time range and a search for a reference or an amount.
 */
export const HISTORY_TABS = ["deposit", "withdraw", "game", "reward"] as const;
export type HistoryTab = (typeof HISTORY_TABS)[number];
export const isHistoryTab = (value: unknown): value is HistoryTab => (HISTORY_TABS as readonly unknown[]).includes(value);

/** Each history's name, painted piece and what its empty list says, wherever it is offered (the wallet, the account sheet). */
export const HISTORY_TAB_INFO: Readonly<Record<HistoryTab, { label: string; icon: GameIconName; empty: string }>> = {
  deposit: { label: "ฝากเงิน", icon: "wallet", empty: "ยังไม่มีรายการฝาก" },
  withdraw: { label: "ถอนเงิน", icon: "money-bag", empty: "ยังไม่มีรายการถอน" },
  game: { label: "โยกเงินเกมส์", icon: "slot-machine", empty: "ยังไม่มีรายการโยกเงินเข้าเกมส์" },
  reward: { label: "โปรและกิจกรรม", icon: "gift", empty: "ยังไม่มีรายการโปรโมชั่นหรือกิจกรรม" },
};

/** Each tab's filter chips, in order; the first shows everything. */
export const HISTORY_FILTERS = {
  deposit: ["all", "done", "pending", "failed"],
  withdraw: ["all", "done", "pending", "failed"],
  game: ["all", "pussy888", "kiss918"],
  // staff: credit and points staff added or took from the back office (and the points a credit top-up earned)
  reward: ["all", "promo", "activity", "cashback", "staff"],
} as const satisfies Record<HistoryTab, readonly string[]>;
export type HistoryFilter = (typeof HISTORY_FILTERS)[HistoryTab][number];

/** How many days back to look; 0 is everything. */
export const HISTORY_RANGES = [0, 7, 30, 90] as const;
export type HistoryRange = (typeof HISTORY_RANGES)[number];

export const HISTORY_PAGE_SIZE = 15;

export type HistoryQuery = { tab: HistoryTab; filter: HistoryFilter; range: HistoryRange; search: string; page: number };

export type HistoryStatus = "done" | "pending" | "failed" | "expired" | "returned";

/**
 * One entry of a history. `kind` names what happened: deposit, withdraw, game_in, game_out, or a reward's
 * ledger kind (bonus, voucher, level_bonus, game, adjust, cashback_earn, cashback_claim, aff_earn, aff_transfer,
 * wheel, checkin, mission, redeem, points_deposit, points_topup, points_adjust). `adjust` is credit staff added
 * (with the points it earned, under one reference) or took; points_topup the points of a credit top-up from before
 * those shared a reference; points_adjust points staff added or took.
 */
export type HistoryItem = {
  id: string;
  at: number;
  kind: string;
  game: TransferGameId | null;
  /** signed satang: the main balance, or for cashback_earn and aff_earn the wallet it went into */
  money: number;
  /** signed points */
  points: number;
  status: HistoryStatus;
  /** the reference to quote to staff */
  ref: string | null;
  /** deposits: by bank transfer or a payment gateway's QR; the bonus paid with it (satang) */
  method: "bank" | "gateway" | null;
  bonus: number;
  /** withdrawals: the bank code and the account's last digits it was paid to */
  bank: { code: string; last: string } | null;
  /** game moves staff made for the member; credit and points staff added or took */
  byStaff: boolean;
  /** credit staff added that went to the credit held while the member is under a condition (เครดิตรอเติม) */
  held: boolean;
  /** withdrawals: credit cut above the member's withdrawal cap with it (satang; 0 for none) */
  cut: number;
  /** what the member should read with it: the reason a deposit or withdrawal was refused, a reward's note */
  note: string | null;
  /** the note's values when it was written from a pattern (the note is then the message key: "คูปอง {code}") */
  noteVars?: Record<string, string>;
  /** when it was reviewed or finished */
  doneAt: number | null;
};

export type HistoryPage = { items: HistoryItem[]; total: number; page: number; pages: number };

/** A query from the browser, kept to the lists above (anything else falls back to its first choice). */
export function historyQuery(input: unknown): HistoryQuery {
  const raw = (input ?? {}) as Record<string, unknown>;
  const tab = isHistoryTab(raw.tab) ? raw.tab : "deposit";
  const filters: readonly string[] = HISTORY_FILTERS[tab];
  const filter = (typeof raw.filter === "string" && filters.includes(raw.filter) ? raw.filter : "all") as HistoryFilter;
  const range = (HISTORY_RANGES as readonly unknown[]).includes(raw.range) ? (raw.range as HistoryRange) : 0;
  const search = typeof raw.search === "string" ? raw.search.slice(0, 40) : "";
  const page = Number.isInteger(raw.page) && (raw.page as number) >= 1 ? Math.min(raw.page as number, 10_000) : 1;
  return { tab, filter, range, search, page };
}
