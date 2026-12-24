import type { Mission } from "@/server/rules/activities";
import { formatMoney } from "./format";

/** Stored units as credits in the page's language, whole unless there are cents: 30000 → "300 credits" */
const baht = (satang: number, t: (key: string, vars?: Record<string, string | number>) => string) =>
  t("{amount} เครดิต", { amount: formatMoney(satang / 100, satang % 100 === 0 ? 0 : 2) });

/** A daily mission's goal in words ("ฝากเงินครบ ฿300"), for its card and the rules sheet. */
export function missionTitle(m: Pick<Mission, "kind" | "target">, t: (key: string, vars?: Record<string, string | number>) => string) {
  if (m.kind === "deposit") return t("ฝากเงินครบ {amount}", { amount: baht(m.target, t) });
  if (m.kind === "play") return t("ยอดเล่นครบ {amount}", { amount: baht(m.target, t) });
  if (m.kind === "checkin") return t("เช็คอินวันนี้");
  return t("หมุนกงล้อ {n} ครั้ง", { n: m.target });
}
