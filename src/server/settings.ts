import "server-only";
import { json, q } from "@/server/db";
import { shortLived } from "@/server/memo";
import { DEFAULT_ACTIVITIES, type ActivitySettings } from "@/server/rules/activities";
import { DEFAULT_POINT_RULE, type PointRule } from "@/server/rules/points";
import { DEFAULT_BANK_LIST, type BankListSetting } from "@/server/rules/banks";
import { DEFAULT_TICKER, type TickerSettings } from "@/server/rules/ticker";
import { DEFAULT_LOGIN_POPUP, type LoginPopup } from "@/server/rules/login-popup";
import { DEFAULT_DEPOSIT_RULES, type DepositRules } from "@/server/rules/deposit-accounts";
import { DEFAULT_TRANSFER_GAMES, type TransferGamesSetting } from "@/lib/transfer-games";
import { DEFAULT_GUARD, type GuardSettings } from "@/server/rules/credit-guard";

/**
 * The settings staff edit in the back office (/settings, /activities), read from the `settings`
 * table and merged over the same defaults the back office uses (../genz-console/src/server/catalog.ts).
 */

export interface WalletSettings {
  depositMin: number;
  depositMax: number;
  withdrawMin: number;
  withdrawMax: number;
  withdrawPerDay: number;
  /** demo installs only: credit a deposit as soon as the member confirms it */
  depositAutoApprove: boolean;
  slipRequired: boolean;
  depositWindowMin: number;
}

export interface RewardSettings {
  /** basis points: 500 = 5% */
  cashbackBp: number;
  aff1Bp: number;
  aff2Bp: number;
  /** withdrawal caps (อั้นถอน, server/rules/credit-guard): claimed cashback / referral earnings times this; 0 for none */
  cashbackCapX: number;
  affiliateCapX: number;
}

export interface SiteSettings {
  demoMode: boolean;
  otpRequired: boolean;
  registrationOpen: boolean;
  /** the admin's Telegram: "@name" or a t.me link, empty until staff set it */
  telegram: string;
  /** a member must say where they heard of the site (a sign-up source) to sign up, while there are any */
  sourceRequired: boolean;
  phone: string;
  announcement: string;
  announcementI18n: Partial<Record<string, string>>;
  gameAndroidUrl: string;
  gameIosUrl: string;
  /** the chat widget staff set (lib/live-chat.ts reads it); null for none */
  liveChat: unknown;
}

const DEFAULTS = {
  wallet: {
    depositMin: 100_00,
    depositMax: 100_000_00,
    withdrawMin: 100_00,
    withdrawMax: 50_000_00,
    withdrawPerDay: 5,
    depositAutoApprove: false,
    slipRequired: true,
    depositWindowMin: 15,
  } as WalletSettings,
  rewards: { cashbackBp: 500, aff1Bp: 80, aff2Bp: 20, cashbackCapX: 0, affiliateCapX: 0 } as RewardSettings,
  site: {
    demoMode: false,
    otpRequired: false,
    registrationOpen: true,
    telegram: "",
    sourceRequired: true,
    phone: "02-000-0000",
    announcement: "",
    announcementI18n: {},
    // From the pussy888 days (an app to download); AMB's games open on the site, so these are no longer shown.
    gameAndroidUrl: "",
    gameIosUrl: "",
    liveChat: null,
  } as SiteSettings,
  points: DEFAULT_POINT_RULE as PointRule,
  activities: DEFAULT_ACTIVITIES as ActivitySettings,
  install: { mode: null as "production" | "staging" | null, at: 0 },
  /** banks members may pick when linking their account, and their order (the back office's bank list) */
  banks: DEFAULT_BANK_LIST as BankListSetting,
  /** the home page's scrolling ticker (the back office's ticker page) */
  ticker: DEFAULT_TICKER as TickerSettings,
  /** the announcements signed-in members see in a popup (the back office's popup page) */
  loginPopup: DEFAULT_LOGIN_POPUP as LoginPopup,
  /** member groups for the deposit accounts and the daily-cap switch (the back office's bank accounts page) */
  depositRules: DEFAULT_DEPOSIT_RULES as DepositRules,
  /** where members download the Pussy888 and 918Kiss apps (the back office's Pussy888 / 918Kiss page) */
  transferGames: DEFAULT_TRANSFER_GAMES as TransferGamesSetting,
  /** the credit guard: no new credit while a member is under a condition (server/rules/credit-guard; the back office's settings page) */
  guard: DEFAULT_GUARD as GuardSettings,
};

export type Settings = typeof DEFAULTS;

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function merge<T>(base: T, override: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(override)) return (override ?? base) as T;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(override)) out[k] = k in base ? merge((base as Record<string, unknown>)[k], v) : v;
  return out as T;
}

/**
 * Every setting, stored values over the defaults, read now. This is what "use cache" functions call: they
 * keep their own copy, and Next.js refuses one that waits on a read another request started (getSettings).
 */
export async function readSettings(): Promise<Settings> {
  const rows = await q<{ key: string; value: string }>("SELECT `key`, `value` FROM settings WHERE `key` IN (?)", Object.keys(DEFAULTS));
  const stored = new Map(rows.map((r) => [r.key, json.parse<unknown>(r.value, undefined)]));
  const out = {} as Record<string, unknown>;
  for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) out[key] = merge(DEFAULTS[key], stored.get(key));
  return out as Settings;
}

/**
 * Every setting, kept a few seconds per process; requests arriving while it is read share that one read.
 * Not inside "use cache" functions: they call readSettings.
 */
export const getSettings: () => Promise<Settings> = shortLived(5_000, readSettings);

export async function getSetting<K extends keyof Settings>(key: K): Promise<Settings[K]> {
  return (await getSettings())[key];
}
