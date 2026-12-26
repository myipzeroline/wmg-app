import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { closePool, q, q1, run } from "@/server/db";
import { requestWithdrawal } from "@/server/finance";
import { move } from "@/server/wallet";

/*
 * A withdrawal of everything under a withdrawal cap, on MariaDB. Needs TEST_DATABASE_URL: a disposable database holding
 * both apps' schema (the back office's migrations up to 42 applied); the tables below are emptied before each test.
 * Never the live database: the config hands a test only TEST_DATABASE_URL.
 */
const hasTestDb = !!process.env.DATABASE_URL && process.env.ALLOW_DB_RESET === "yes-destroy-data";
const now = Date.UTC(2026, 11, 26, 5, 0);
const HOUR = 3_600_000;
const TABLES = ["transactions", "withdrawals", "member_conditions", "users", "settings"];

/** Withdrawals of 60 to 50,000 credits, the guard on with its line at 3 credits, VIP levels off. */
async function settings() {
  const rows: [string, unknown][] = [
    ["wallet", { withdrawMin: 60_00, withdrawMax: 50_000_00, withdrawPerDay: 20 }],
    ["guard", { enabled: true, threshold: 300, sources: { promotion: true, cashback: true, affiliate: true, activity: true }, turnoverFrees: false }],
    ["activities", { levels: { enabled: false } }],
  ];
  for (const [key, value] of rows) await run("INSERT INTO settings (`key`, `value`, updated_at) VALUES (?, ?, ?)", key, JSON.stringify(value), now);
}

/** A member with a bank account and `balance` in the main wallet, under a promotion's condition with `cap` since an hour ago. */
async function capped(phone: string, balance: number, cap: number) {
  const id = (
    await run(
      "INSERT INTO users (phone, password_hash, name, ref_code, created_at, role, status, bank_code, bank_account, bank_name) VALUES (?, 'x', 'ทดสอบ', ?, ?, 'member', 'active', 'aba', '000123456', 'TEST MEMBER')",
      phone,
      `R${phone.slice(-6)}`,
      now - 24 * HOUR,
    )
  ).lastId;
  await move(id, "balance", balance, "deposit", { note: "ทดสอบ", now: now - 2 * HOUR });
  await run("UPDATE users SET condition_source = 'promotion', condition_note = 'โปรทดสอบ', condition_since = ?, condition_cap = ? WHERE id = ?", now - HOUR, cap, id);
  return id;
}

const balanceOf = async (id: number) => Number((await q1<{ balance: number }>("SELECT balance FROM users WHERE id = ?", id))?.balance);

describe.skipIf(!hasTestDb)("withdrawing everything under a withdrawal cap on MariaDB", () => {
  beforeEach(async () => {
    await run("SET FOREIGN_KEY_CHECKS = 0");
    for (const t of TABLES) await run(`TRUNCATE TABLE ${t}`);
    await run("SET FOREIGN_KEY_CHECKS = 1");
    await settings();
  });
  afterAll(async () => {
    await closePool();
  });

  test("what is above the cap is cut with the withdrawal: in the ledger under its reference, and on the withdrawal", async () => {
    const id = await capped("0811111111", 800_00, 500_00);
    const r = await requestWithdrawal(id, null, now);
    expect(r).toMatchObject({ ok: true, amount: 500_00, capped: null, cut: 300_00 });
    expect(await balanceOf(id)).toBe(0);
    const w = await q1<{ amount: number; cap_cut: number; ref: string }>("SELECT amount, cap_cut, ref FROM withdrawals WHERE user_id = ?", id);
    expect(w).toMatchObject({ amount: 500_00, cap_cut: 300_00 });
    const moves = await q<{ type: string; amount: number; ref: string }>("SELECT type, amount, ref FROM transactions WHERE user_id = ? AND type IN ('cap_cut','withdraw') ORDER BY id", id);
    expect(moves.map((m) => [m.type, Number(m.amount)])).toEqual([
      ["cap_cut", -300_00],
      ["withdraw", -500_00],
    ]);
    expect(new Set(moves.map((m) => m.ref))).toEqual(new Set([w!.ref]));
  });

  test("own money refunded from a withdrawal made before the condition, turned down during it, is room on top of the cap", async () => {
    // Cap 500; an earlier withdrawal of 1,000 was turned down after the condition began and came back into the balance.
    const id = await capped("0822222222", 1_500_00, 500_00);
    await run(
      "INSERT INTO withdrawals (user_id, amount, bank_code, bank_account, bank_name, status, created_at, reviewed_at) VALUES (?, 100000, 'aba', '000123456', 'TEST MEMBER', 'rejected', ?, ?)",
      id,
      now - 2 * HOUR,
      now - HOUR / 2,
    );
    const r = await requestWithdrawal(id, null, now);
    expect(r).toMatchObject({ ok: true, amount: 1_500_00, cut: 0 });
  });

  test("a cap that leaves less than the minimum refuses the withdrawal and cuts nothing", async () => {
    const id = await capped("0833333333", 800_00, 50_00);
    const r = await requestWithdrawal(id, null, now);
    expect(r.ok).toBe(false);
    expect(await balanceOf(id)).toBe(800_00);
    expect(await q1("SELECT 1 AS x FROM transactions WHERE user_id = ? AND type = 'cap_cut'", id)).toBeUndefined();
  });
});
