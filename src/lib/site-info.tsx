"use client";

import { createContext, use, type ReactNode } from "react";
import type { SiteInfo } from "@/server/public";

/** The back office's settings every screen may need (limits, activity rules, contact), from the root layout. */
const SiteInfoContext = createContext<SiteInfo | null>(null);

export function SiteInfoProvider({ value, children }: { value: SiteInfo | null; children: ReactNode }) {
  return <SiteInfoContext value={value}>{children}</SiteInfoContext>;
}

/** Null only when the database could not be read when the page was built. */
export function useSiteInfo() {
  return use(SiteInfoContext);
}

/** Satang as the screens show baht: 12345 → 123.45 */
export const toBaht = (satang: number) => satang / 100;

/** Telegram usernames: a letter, then letters, digits or underscores, 5 to 32 in all. */
const TELEGRAM_NAME = /^[A-Za-z][A-Za-z0-9_]{4,31}$/;

/** The chat link for the admin's Telegram as staff set it ("@name", or a t.me link); null while none is set. */
export function telegramChatUrl(contact: string): string | null {
  const c = contact.trim();
  if (/^https:\/\/t\.me\/\S+$/i.test(c)) return c;
  const name = c.replace(/^@/, "");
  return TELEGRAM_NAME.test(name) ? `https://t.me/${name}` : null;
}

/** How the admin's Telegram reads on screen: "@name"; empty for an invite link or while none is set. */
export function telegramHandle(contact: string): string {
  const name = contact.trim().replace(/^@/, "");
  return TELEGRAM_NAME.test(name) ? `@${name}` : "";
}
