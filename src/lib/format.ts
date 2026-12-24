import { maskMobile } from "./phone";

const money2 = new Intl.NumberFormat("th-TH", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const money0 = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });

/** 1250 -> "1,250.00" (decimals 2) or "1,250" (decimals 0) */
export function formatMoney(value: number, decimals: 0 | 2 = 2) {
  return (decimals === 2 ? money2 : money0).format(value);
}

/** A bank account number in groups of three, as Cambodian banks print it (000 123 456); short ones as they are. */
export function formatAccountNo(account: string) {
  const d = account.replace(/\D/g, "");
  return d.length >= 8 ? d.replace(/(\d{3})(?=\d)/g, "$1 ") : account;
}

/** What to paste into a banking app's account field: the digits alone. */
export const accountDigits = (account: string) => account.replace(/\D/g, "") || account;

/** "012345678" -> "01x-xxx-678" (src/lib/phone.ts) */
export function maskPhone(phone: string) {
  return maskMobile(phone);
}

/** Local calendar day, e.g. "2026-12-07" */
export function dayKey(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/** Seconds -> "05:12:09" */
export function formatCountdown(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h, m, sec].map((v) => String(v).padStart(2, "0")).join(":");
}

export function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}
