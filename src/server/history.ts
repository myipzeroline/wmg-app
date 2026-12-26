import "server-only";
import { q, tolerateMissingColumn, tolerateMissingTable } from "@/server/db";
import { HISTORY_PAGE_SIZE, type HistoryItem, type HistoryPage, type HistoryQuery, type HistoryStatus } from "@/lib/history";
import { isTransferGameId } from "@/lib/transfer-games";

const DAY = 86_400_000;

/** What a search can match: part of a reference or a note, or an amount in baht ("500", "1,000", "99.50"). */
function searchTerms(search: string) {
  const text = search.trim().slice(0, 40);
  if (!text) return null;
  const plain = text.replace(/,/g, "");
  const baht = /^\d{1,9}(\.\d{1,2})?$/.test(plain) ? Number(plain) : null;
  return {
    like: `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`,
    satang: baht === null ? -1 : Math.round(baht * 100),
    points: baht !== null && Number.isInteger(baht) ? baht : -1,
  };
}

/**
 * Notes both apps write with values in them ("คูปอง WELCOME", "เช็คอินวันที่ 3"), as the message key they were
 * written from and its values, so the screen shows them in the member's language. Other notes are keys already.
 */
const NOTE_PATTERNS: [RegExp, string, string[]][] = [
  [/^คูปอง (\S+)$/, "คูปอง {code}", ["code"]],
  [/^โบนัสเลื่อนระดับ (.+)$/, "โบนัสเลื่อนระดับ {level}", ["level"]],
  [/^รางวัลทัวร์นาเมนต์ อันดับ (\d+) สัปดาห์ (\S+)$/, "รางวัลทัวร์นาเมนต์ อันดับ {place} สัปดาห์ {week}", ["place", "week"]],
  [/^คืนยอดเสียสุทธิสัปดาห์ (\S+) - (\S+)$/, "คืนยอดเสียสุทธิสัปดาห์ {from} - {to}", ["from", "to"]],
  [/^ค่าแนะนำเพื่อนจากยอดเล่นวันที่ (\S+)$/, "ค่าแนะนำเพื่อนจากยอดเล่นวันที่ {day}", ["day"]],
  [/^เช็คอินวันที่ (\d+)$/, "เช็คอินวันที่ {day}", ["day"]],
  [/^ภารกิจรายวัน: ฝากเงินครบ ([\d,.]+) เครดิต$/, "ภารกิจรายวัน: ฝากเงินครบ {amount} เครดิต", ["amount"]],
  [/^ภารกิจรายวัน: เล่นครบ ([\d,.]+) เครดิต$/, "ภารกิจรายวัน: เล่นครบ {amount} เครดิต", ["amount"]],
  [/^ภารกิจรายวัน: หมุนกงล้อครบ (\d+) ครั้ง$/, "ภารกิจรายวัน: หมุนกงล้อครบ {n} ครั้ง", ["n"]],
  [/^ชำระไม่สำเร็จ \((.+)\)$/, "ชำระไม่สำเร็จ ({status})", ["status"]],
];

export function noteOf(note: string | null | undefined): Pick<HistoryItem, "note" | "noteVars"> {
  if (!note) return { note: null };
  for (const [pattern, key, names] of NOTE_PATTERNS) {
    const m = pattern.exec(note);
    if (m) return { note: key, noteVars: Object.fromEntries(names.map((name, i) => [name, m[i + 1]])) };
  }
  return { note };
}

const empty = (item: Partial<HistoryItem> & Pick<HistoryItem, "id" | "at" | "kind" | "status">): HistoryItem => ({
  game: null,
  money: 0,
  points: 0,
  ref: null,
  method: null,
  bonus: 0,
  bank: null,
  byStaff: false,
  held: false,
  cut: 0,
  doneAt: null,
  ...item,
  ...noteOf(item.note),
});

const pageOf = (query: HistoryQuery, total: number, items: HistoryItem[]): HistoryPage => ({
  items,
  total,
  page: query.page,
  pages: Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE)),
});

/** A page of one of the member's histories (lib/history). */
export async function historyPage(userId: number, query: HistoryQuery, now = Date.now()): Promise<HistoryPage> {
  const since = query.range > 0 ? now - query.range * DAY : 0;
  const offset = (query.page - 1) * HISTORY_PAGE_SIZE;
  const find = searchTerms(query.search);
  if (query.tab === "deposit") return deposits(userId, query, since, offset, find);
  if (query.tab === "withdraw") return withdrawals(userId, query, since, offset, find);
  if (query.tab === "game") return gameMoves(userId, query, since, offset, find);
  return rewards(userId, query, since, offset, find);
}

type Find = ReturnType<typeof searchTerms>;

const REVIEW: Record<string, HistoryStatus> = { approved: "done", pending: "pending", rejected: "failed", expired: "expired" };

/** Deposits as the member made them (a QR not yet paid is still the deposit card's, not history). */
async function deposits(userId: number, query: HistoryQuery, since: number, offset: number, find: Find): Promise<HistoryPage> {
  const status = { all: "", done: "AND status = 'approved'", pending: "AND status = 'pending'", failed: "AND status IN ('rejected','expired')" }[query.filter as "all"] ?? "";
  const where = `WHERE user_id = ? AND status <> 'awaiting' ${status} AND created_at >= ? ${find ? "AND (ref LIKE ? OR amount = ?)" : ""}`;
  const params = [userId, since, ...(find ? [find.like, find.satang] : [])];
  const [rows, [count]] = await Promise.all([
    q<{ id: number; amount: number; bonus: number | null; status: string; method: string | null; ref: string | null; note: string | null; created_at: number; reviewed_at: number | null }>(
      `SELECT id, amount, bonus, status, method, ref, note, created_at, reviewed_at FROM deposits ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
      ...params,
      HISTORY_PAGE_SIZE,
      offset,
    ),
    q<{ n: number }>(`SELECT COUNT(*) AS n FROM deposits ${where}`, ...params),
  ]);
  return pageOf(
    query,
    Number(count?.n ?? 0),
    rows.map((d) => {
      const state = REVIEW[d.status] ?? "pending";
      return empty({
        id: `d${d.id}`,
        at: Number(d.created_at),
        kind: "deposit",
        money: Number(d.amount),
        status: state,
        ref: d.ref,
        method: d.method === "gateway" ? "gateway" : "bank",
        bonus: Number(d.bonus ?? 0),
        note: state === "failed" ? d.note : null,
        doneAt: d.reviewed_at === null ? null : Number(d.reviewed_at),
      });
    }),
  );
}

/** Withdrawals, with the bank account they were paid to (its last digits only). */
async function withdrawals(userId: number, query: HistoryQuery, since: number, offset: number, find: Find): Promise<HistoryPage> {
  const status = { all: "", done: "AND status = 'approved'", pending: "AND status = 'pending'", failed: "AND status = 'rejected'" }[query.filter as "all"] ?? "";
  const where = `WHERE user_id = ? ${status} AND created_at >= ? ${find ? "AND (ref LIKE ? OR amount = ?)" : ""}`;
  const params = [userId, since, ...(find ? [find.like, find.satang] : [])];
  const [rows, [count]] = await Promise.all([
    q<{ id: number; amount: number; status: string; bank_code: string | null; bank_account: string | null; ref: string | null; note: string | null; created_at: number; reviewed_at: number | null }>(
      `SELECT id, amount, status, bank_code, bank_account, ref, note, created_at, reviewed_at FROM withdrawals ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
      ...params,
      HISTORY_PAGE_SIZE,
      offset,
    ),
    q<{ n: number }>(`SELECT COUNT(*) AS n FROM withdrawals ${where}`, ...params),
  ]);
  // Credit cut above a withdrawal cap with these withdrawals (the back office's migration 42; none before it).
  const ids = rows.map((w) => w.id);
  const cuts = ids.length
    ? await tolerateMissingColumn(() => q<{ id: number; cap_cut: number }>("SELECT id, cap_cut FROM withdrawals WHERE id IN (?) AND cap_cut > 0", ids), [])
    : [];
  const cutOf = new Map(cuts.map((c) => [Number(c.id), Number(c.cap_cut)]));
  return pageOf(
    query,
    Number(count?.n ?? 0),
    rows.map((w) => {
      const state = REVIEW[w.status] ?? "pending";
      const digits = (w.bank_account ?? "").replace(/\D/g, "");
      return empty({
        id: `w${w.id}`,
        at: Number(w.created_at),
        kind: "withdraw",
        money: -Number(w.amount),
        status: state,
        ref: w.ref,
        bank: w.bank_code ? { code: w.bank_code, last: digits.slice(-4) } : null,
        cut: cutOf.get(Number(w.id)) ?? 0,
        note: state === "failed" ? w.note : null,
        doneAt: w.reviewed_at === null ? null : Number(w.reviewed_at),
      });
    }),
  );
}

const MOVE: Record<string, HistoryStatus> = { done: "done", pending: "pending", unknown: "pending", returned: "returned", failed: "failed" };

/** Money moved to and from Pussy888 and 918Kiss: a positive move went into the game, so it left the main balance. */
async function gameMoves(userId: number, query: HistoryQuery, since: number, offset: number, find: Find): Promise<HistoryPage> {
  const product = query.filter === "pussy888" || query.filter === "kiss918" ? "AND product = ?" : "";
  const where = `WHERE user_id = ? ${product} AND created_at >= ? ${find ? "AND (order_id LIKE ? OR ABS(amount) = ?)" : ""}`;
  const params = [userId, ...(product ? [query.filter] : []), since, ...(find ? [find.like, find.satang] : [])];
  const read = () =>
    Promise.all([
      q<{ id: number; order_id: string; product: string; amount: number; reason: string | null; status: string; created_at: number; finished_at: number | null }>(
        `SELECT id, order_id, product, amount, reason, status, created_at, finished_at FROM transfer_moves ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
        ...params,
        HISTORY_PAGE_SIZE,
        offset,
      ),
      q<{ n: number }>(`SELECT COUNT(*) AS n FROM transfer_moves ${where}`, ...params),
    ]);
  // Before the back office made transfer_moves there are no moves to show.
  const [rows, [count]] = await tolerateMissingTable(read, [[], [{ n: 0 }]] as Awaited<ReturnType<typeof read>>);
  return pageOf(
    query,
    Number(count?.n ?? 0),
    rows.map((m) =>
      empty({
        id: `g${m.id}`,
        at: Number(m.created_at),
        kind: Number(m.amount) > 0 ? "game_in" : "game_out",
        game: isTransferGameId(m.product) ? m.product : null,
        money: -Number(m.amount),
        status: MOVE[m.status] ?? "pending",
        ref: m.order_id,
        byStaff: m.reason === "staff",
        doneAt: m.finished_at === null ? null : Number(m.finished_at),
      }),
    ),
  );
}

/** Ledger kinds that are rewards, and the filter each belongs to (1 promotions, 2 activities, 3 cashback and referrals, 5 staff, 4 other). */
const REWARD_TYPES = ["bonus", "voucher", "level_bonus", "game", "adjust", "cashback_earn", "cashback_claim", "aff_earn", "aff_transfer"];
const CATEGORY = { promo: 1, activity: 2, cashback: 3, staff: 5 } as const;
const ACTIVITY_POINTS = ["wheel", "checkin", "mission", "redeem"];
/** What staff added or took from the back office: theirs to explain (their note may be internal), done by staff. */
const BY_STAFF = ["adjust", "points_adjust", "points_topup"];

/**
 * Promotions, activities and points: the money ledger's rewards and the points ledger together, one entry per
 * event. A wheel spin or a shop redemption writes both ledgers under one reference, so they are read as one
 * (its points spent and the credit won). A move between the member's own wallets is shown once, on the main
 * balance's side.
 */
async function rewards(userId: number, query: HistoryQuery, since: number, offset: number, find: Find): Promise<HistoryPage> {
  const category = CATEGORY[query.filter as keyof typeof CATEGORY] ?? null;
  const money = `SELECT COALESCE(ref, CONCAT('t', id)) AS k, id, created_at AS happened, amount AS money, 0 AS points, type AS tkind, NULL AS pkind, wallet, note, ref,
      CASE WHEN type IN ('bonus','voucher','level_bonus') THEN 1 WHEN type = 'game' THEN 2 WHEN type IN ('cashback_earn','cashback_claim','aff_earn','aff_transfer') THEN 3 WHEN type = 'adjust' THEN 5 ELSE 4 END AS cat
    FROM transactions WHERE user_id = ? AND type IN (${REWARD_TYPES.map(() => "?").join(",")})
      AND NOT (wallet <> 'balance' AND type IN ('cashback_claim','aff_transfer')) AND created_at >= ? ${find ? "AND (ref LIKE ? OR note LIKE ? OR ABS(amount) = ?)" : ""}`;
  const points = `SELECT COALESCE(ref, CONCAT('p', id)) AS k, id, created_at, 0, amount, NULL, kind, NULL, note, ref,
      CASE WHEN kind IN ('wheel','checkin','mission','redeem','deposit') THEN 2 WHEN kind IN ('topup','adjust') THEN 5 ELSE 4 END
    FROM point_moves WHERE user_id = ? AND created_at >= ? ${find ? "AND (ref LIKE ? OR note LIKE ? OR ABS(amount) = ?)" : ""}`;
  const params = [
    userId,
    ...REWARD_TYPES,
    since,
    ...(find ? [find.like, find.like, find.satang] : []),
    userId,
    since,
    ...(find ? [find.like, find.like, find.points] : []),
  ];
  const grouped = `SELECT k, MAX(id) AS id, MIN(happened) AS happened, SUM(money) AS money, SUM(points) AS points, MAX(tkind) AS tkind, MAX(pkind) AS pkind,
      MAX(wallet) AS wallet, MAX(note) AS note, MAX(ref) AS ref, MIN(cat) AS cat
    FROM (${money} UNION ALL ${points}) x GROUP BY k ${category ? "HAVING MIN(cat) = ?" : ""}`;
  const groupParams = [...params, ...(category ? [category] : [])];
  const [rows, [count]] = await Promise.all([
    q<{ k: string; happened: number; money: number; points: number; tkind: string | null; pkind: string | null; wallet: string | null; note: string | null; ref: string | null }>(
      `${grouped} ORDER BY happened DESC, id DESC LIMIT ? OFFSET ?`,
      ...groupParams,
      HISTORY_PAGE_SIZE,
      offset,
    ),
    q<{ n: number }>(`SELECT COUNT(*) AS n FROM (${grouped}) g`, ...groupParams),
  ]);
  return pageOf(
    query,
    Number(count?.n ?? 0),
    rows.map((r) => {
      const kind = r.pkind && ACTIVITY_POINTS.includes(r.pkind) ? r.pkind : (r.tkind ?? `points_${r.pkind ?? "adjust"}`);
      return empty({
        id: `r${r.k}`,
        at: Number(r.happened),
        kind,
        money: Number(r.money),
        points: Number(r.points),
        status: "done",
        // Activities name themselves; a reference is only worth showing on what staff paid or a coupon.
        ref: ACTIVITY_POINTS.includes(kind) || kind.startsWith("points_") ? null : r.ref,
        // What staff typed on an adjustment is theirs (it may be an internal note); the system's own notes show.
        note: BY_STAFF.includes(kind) ? null : r.note,
        byStaff: BY_STAFF.includes(kind),
        // Credit staff added while the member was under a condition waits as held credit (a deduction never is).
        held: r.wallet === "held",
      });
    }),
  );
}
