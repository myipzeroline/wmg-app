import "server-only";
import { liveChatOf } from "@/lib/live-chat";
import type { Locale } from "@/i18n/config";
import { isBirthdayScope, timeWindow, type BirthdayScope } from "@/lib/promo-rules";
import { pushPublicKey } from "./push";
import { cacheLife, cacheTag } from "next/cache";
import { isImageRef } from "@/lib/media-ref";
import { json, q } from "@/server/db";
import { addDays, dayKey } from "@/server/rules/time";
import { readSettings } from "@/server/settings";
import { readGuard, sourceOn } from "@/server/rules/credit-guard";
import { readTransferGames, TRANSFER_GAME_IDS, type TransferGameId } from "@/lib/transfer-games";
import { bahtPerCredit, reportsReady, transferReady } from "@/server/transfer-api";
import { memberBanks } from "@/server/rules/banks";
import { liveMissions, placings, tournamentWeek } from "@/server/rules/activities";
import { providerOf } from "@/server/payments/providers";
import { gatewayLogoSrc, gatewayWordmarkSrc } from "@/server/gateway-deposits";
import { parseTesters } from "@/server/payments/rules";
import { interleave, liveNotes, mixNotes, noteText, quickness, tickerNotes } from "@/server/rules/ticker";
import { hasContent, liveSlides, popupStamp, readLoginPopup, slideWords } from "@/server/rules/login-popup";
import { maskMobile } from "@/lib/phone";
import { readSourceI18n, sourceName } from "@/lib/signup-sources";

/**
 * What every visitor sees, cached for a minute: banners, promotions, the site's contact details and
 * limits, the activity rules, the week's top winners and the live ticker. Staff edit all of it in the
 * back office; a change shows here within the cache time.
 */

type Texts = Record<string, Record<string, string>>;

/** Where a visitor's language has no text from staff: Khmer readers get the English before the main text. */
const FALLBACK: Record<Locale, readonly Locale[]> = { km: ["km", "en"], en: ["en"] };

/** Staff's text in the visitor's language (else its fallback), or the main text. */
const pick = (i18n: Texts, locale: Locale, key: string, main: string) => FALLBACK[locale].map((l) => i18n[l]?.[key]?.trim()).find(Boolean) || main;

export interface Banner {
  id: number;
  tag: string;
  title: string;
  subtitle: string;
  cta: string;
  href: string;
  tone: "violet" | "gold" | "red" | "night";
  art: string;
  image: string | null;
  showText: boolean;
}

export async function getBanners(locale: Locale): Promise<Banner[]> {
  "use cache";
  cacheTag("content");
  cacheLife("minutes");
  try {
    const rows = await q<{ id: number; tag: string; title: string; subtitle: string; cta_label: string; cta_href: string; art: string; tone: Banner["tone"]; image: string | null; show_text: number; i18n: string | null }>(
      "SELECT id, tag, title, subtitle, cta_label, cta_href, art, tone, image, show_text, i18n FROM banners WHERE active = 1 ORDER BY sort, id",
    );
    return rows.map((r) => {
      const i18n = json.parse<Texts>(r.i18n, {});
      return {
        id: r.id,
        tag: pick(i18n, locale, "tag", r.tag),
        title: pick(i18n, locale, "title", r.title),
        subtitle: pick(i18n, locale, "subtitle", r.subtitle),
        cta: pick(i18n, locale, "ctaLabel", r.cta_label),
        href: r.cta_href || "/",
        tone: r.tone,
        art: r.art,
        image: r.image,
        showText: r.show_text === 1,
      };
    });
  } catch (error) {
    console.error("[public] banners:", error instanceof Error ? error.message : error);
    return [];
  }
}

export interface Promotion {
  id: number;
  title: string;
  summary: string;
  details: string;
  bonusPercent: number;
  /** satang */
  maxBonus: number;
  minDeposit: number;
  turnoverX: number;
  oncePerUser: boolean;
  /** only for members who haven't deposited in this many days (lib/comeback); 0 for everyone */
  awayDays: number;
  /** happy hour: open from `from` to `to` (minutes of the day, Bangkok), or null for all day (lib/promo-rules) */
  hours: { from: number; to: number } | null;
  /** a birthday promotion: on the day, the week from it, or the month it falls in */
  birthday: BirthdayScope | null;
  /** the deposit that makes this many days in a row (0: not a streak promotion) */
  streakDays: number;
  /** withdrawals capped at the deposit times this while the bonus's condition lasts (0: no cap) */
  withdrawCapX: number;
  /** a fixed most withdrawn under it (stored units; 0: none); with the multiple too, the tighter applies */
  withdrawCapMax: number;
  /** the most a deposit may be to take it (stored units; 0: none); the same as the minimum: that amount only (lib/promo-offer) */
  maxDeposit: number;
  /** only with the member's first deposit */
  firstDepositOnly: boolean;
  /** picture reference (src/lib/media-ref), or null */
  image: string | null;
}

export async function getPromotions(locale: Locale): Promise<Promotion[]> {
  "use cache";
  // The settings too: a withdrawal cap applies only while the credit guard and its promotion source are on.
  cacheTag("content", "settings");
  cacheLife("minutes");
  try {
    // away_days comes with the back office's migration 23.
    // window_from, window_to, birthday and streak_days come with its migration 35.
    const rows = await q<{
      id: number;
      title: string;
      summary: string;
      details: string;
      bonus_percent: number;
      max_bonus: number;
      min_deposit: number;
      turnover_x: number;
      once_per_user: number;
      away_days?: number;
      window_from?: number | null;
      window_to?: number | null;
      birthday?: string | null;
      streak_days?: number;
      /** the back office's migration 42 */
      withdraw_cap_x?: number;
      /** its migration 44 */
      withdraw_cap_max?: number;
      first_deposit_only?: number;
      /** its migration 45 */
      max_deposit?: number;
      i18n: string | null;
      image: string | null;
    }>(
      "SELECT * FROM promotions WHERE active = 1 ORDER BY sort, id",
    );
    // A withdrawal cap is kept only while the credit guard and its promotion source are on: none shows otherwise.
    const capsOn = sourceOn(readGuard((await readSettings()).guard), "promotion");
    return rows.map((r) => {
      const i18n = json.parse<Texts>(r.i18n, {});
      return {
        id: r.id,
        title: pick(i18n, locale, "title", r.title),
        summary: pick(i18n, locale, "summary", r.summary),
        details: pick(i18n, locale, "details", r.details),
        bonusPercent: Number(r.bonus_percent),
        maxBonus: Number(r.max_bonus),
        minDeposit: Number(r.min_deposit),
        turnoverX: Number(r.turnover_x),
        oncePerUser: r.once_per_user === 1,
        awayDays: Number(r.away_days ?? 0),
        hours: timeWindow(r.window_from === null || r.window_from === undefined ? null : Number(r.window_from), r.window_to === null || r.window_to === undefined ? null : Number(r.window_to)),
        birthday: isBirthdayScope(r.birthday) ? r.birthday : null,
        streakDays: Number(r.streak_days ?? 0),
        withdrawCapX: capsOn ? Number(r.withdraw_cap_x ?? 0) : 0,
        withdrawCapMax: capsOn ? Number(r.withdraw_cap_max ?? 0) : 0,
        maxDeposit: Number(r.max_deposit ?? 0),
        firstDepositOnly: Number(r.first_deposit_only ?? 0) === 1,
        image: isImageRef(r.image) ? r.image : null,
      };
    });
  } catch (error) {
    console.error("[public] promotions:", error instanceof Error ? error.message : error);
    return [];
  }
}

/** Live payment gateways for the footer: the provider's name, logo and name drawn as a picture only (never sandbox ones). */
async function publicGateways(): Promise<{ label: string; logo: string | null; wordmark: string | null }[]> {
  const read = (logo: string) =>
    q<{ provider: string; logo: string | null }>(`SELECT provider, ${logo} AS logo FROM payment_gateways WHERE active = 1 AND archived_at IS NULL AND mode = 'live' ORDER BY sort, id`);
  try {
    // The logo column comes with the back office's migration 18.
    const rows = await read("logo").catch((error: { errno?: number }) => (error?.errno === 1054 ? read("NULL") : Promise.reject(error)));
    const seen = new Set<string>();
    return rows.flatMap((r) => {
      const provider = providerOf(r.provider);
      if (!provider || seen.has(provider.label)) return [];
      seen.add(provider.label);
      return [{ label: provider.label, logo: gatewayLogoSrc(provider, r.logo), wordmark: gatewayWordmarkSrc(provider) }];
    });
  } catch (error) {
    if ((error as { errno?: number }).errno !== 1146) console.error("[public] gateways:", error instanceof Error ? error.message : error);
    return [];
  }
}

/**
 * The popup signed-in members see (components/login-popup): the announcements staff switched on, in this
 * language, with a stamp of what they say. Null while the popup is off or has nothing to show.
 */
function loginPopupFor(stored: unknown, locale: Locale) {
  const slides = liveSlides(readLoginPopup(stored))
    .map((s) => (s.image === null || isImageRef(s.image) ? s : { ...s, image: null, width: 0, height: 0 }))
    .filter(hasContent);
  if (slides.length === 0) return null;
  return {
    stamp: popupStamp(slides),
    slides: slides.map((s) => ({ id: s.id, image: s.image, width: s.width, height: s.height, href: s.href, ...slideWords(s, locale) })),
  };
}

export type LoginPopupInfo = NonNullable<ReturnType<typeof loginPopupFor>>;

type TransferGameInfo = {
  live: boolean;
  android: string;
  ios: string;
  /** the web version, played in the phone's browser: offered to every phone */
  web: string;
  /** baht for one credit in the game */
  rate: number;
  /** whether bets there count toward turnover, VIP and cashback (the game's reports can be read) */
  counted: boolean;
};

/** A game is live when this server has its keys and staff show it on the site. */
function transferGamesFor(v: unknown): Record<TransferGameId, TransferGameInfo> {
  const games = readTransferGames(v);
  const out = {} as Record<TransferGameId, TransferGameInfo>;
  for (const id of TRANSFER_GAME_IDS) out[id] = { live: games[id].shown && transferReady(id), android: games[id].android, ios: games[id].ios, web: games[id].web, rate: bahtPerCredit(id), counted: reportsReady(id) };
  return out;
}

/** The sign-up sources members may pick (the back office's Sign-up sources page), named in `locale`. Before migration 38: none. */
async function signupSourcesFor(locale: Locale): Promise<{ id: number; name: string }[]> {
  try {
    const rows = await q<{ id: number; name: string; i18n: string | null }>(
      "SELECT id, name, i18n FROM signup_sources WHERE archived_at IS NULL AND active = 1 ORDER BY sort, id",
    );
    return rows.map((r) => ({ id: Number(r.id), name: sourceName({ name: r.name, i18n: readSourceI18n(r.i18n) }, locale) }));
  } catch (error) {
    if ((error as { errno?: number }).errno === 1146) return [];
    throw error;
  }
}

/** Settings a screen needs, safe to send to every visitor. Money in satang. */
export async function getSiteInfo(locale: Locale) {
  "use cache";
  cacheTag("settings");
  cacheLife("minutes");
  try {
    const [s, brand, gateways, sources] = await Promise.all([readSettings(), readBrand(locale), publicGateways(), signupSourcesFor(locale)]);
    const a = s.activities;
    return {
      brand,
      telegram: s.site.telegram ?? "",
      /** the chat provider's widget staff set (back office › Site settings), null for none */
      liveChat: liveChatOf(s.site.liveChat),
      /** where members may say they heard of the site when they sign up, in the visitor's language */
      sources,
      /** picking one is required (while there are any) */
      sourceRequired: s.site.sourceRequired !== false,
      phone: s.site.phone,
      announcement: FALLBACK[locale].map((l) => s.site.announcementI18n?.[l]?.trim()).find(Boolean) || s.site.announcement,
      registrationOpen: s.site.registrationOpen,
      /** bank codes members may pick when linking their account, in the back office's order */
      banks: memberBanks(s.banks),
      /** live payment gateways (footer: how members can pay) */
      gateways,
      /** the key browsers subscribe to phone notifications with; null while the site can't send them */
      pushKey: pushPublicKey(),
      /** the announcements signed-in members see in a popup; null while there is none */
      loginPopup: loginPopupFor(s.loginPopup, locale),
      wallet: { depositMin: s.wallet.depositMin, depositMax: s.wallet.depositMax, withdrawMin: s.wallet.withdrawMin, withdrawMax: s.wallet.withdrawMax, withdrawPerDay: s.wallet.withdrawPerDay, slipRequired: s.wallet.slipRequired, depositWindowMin: s.wallet.depositWindowMin },
      /** Pussy888 and 918Kiss: whether members can play them now, and where they get the apps */
      transferGames: transferGamesFor(s.transferGames),
      // A claim's withdrawal cap applies only while the credit guard and that source are on: shown as none otherwise.
      rewards: {
        ...s.rewards,
        cashbackCapX: sourceOn(readGuard(s.guard), "cashback") ? s.rewards.cashbackCapX : 0,
        affiliateCapX: sourceOn(readGuard(s.guard), "affiliate") ? s.rewards.affiliateCapX : 0,
      },
      points: s.points,
      wheel: { enabled: a.wheel.enabled, cost: a.wheel.cost, dailyLimit: a.wheel.dailyLimit, turnoverX: a.wheel.turnoverX, prizes: a.wheel.prizes.map((p) => p.amount) },
      checkin: { enabled: a.checkin.enabled, rewards: a.checkin.rewards, requireDeposit: a.checkin.requireDeposit, withinDays: a.checkin.withinDays, minDeposit: a.checkin.minDeposit },
      // VIP levels: null while staff have them switched off (the member site then shows no levels).
      levels:
        a.levels.enabled && a.levels.tiers.length > 0
          ? {
              turnoverX: a.levels.turnoverX,
              tiers: a.levels.tiers.map((t) => ({ name: t.name, minBets: t.minBets, cashbackBp: t.cashbackBp, withdrawDaily: t.withdrawDaily, bonus: t.bonus })),
            }
          : null,
      /** the weekly tournament's prizes and conditions (null while switched off) */
      tournament: a.tournament.enabled ? { prizes: a.tournament.prizes, minBets: a.tournament.minBets, turnoverX: a.tournament.turnoverX } : null,
      /** the daily missions members can do now (empty while switched off) */
      missions: liveMissions(a).map((m) => ({ id: m.id, kind: m.kind, target: m.target, points: m.points })),
      shop: {
        enabled: a.shop.enabled,
        turnoverX: a.shop.turnoverX,
        perMemberDaily: a.shop.perMemberDaily,
        requireDeposit: a.shop.requireDeposit,
        withinDays: a.shop.withinDays,
        minDeposit: a.shop.minDeposit,
        items: a.shop.items.filter((i) => i.active).map((i) => ({ id: i.id, points: i.points, credit: i.credit })),
      },
    };
  } catch (error) {
    console.error("[public] settings:", error instanceof Error ? error.message : error);
    return null;
  }
}

export type SiteInfo = NonNullable<Awaited<ReturnType<typeof getSiteInfo>>>;

const mask = (phone: string | null) => maskMobile(phone);

export interface Win {
  id: string;
  kind: "win";
  phone: string;
  /** satang */
  amount: number;
}

/** The members who won most in the games over the last week (the leaderboard). Phones are masked; nothing is made up. */
export async function getRecentWins(): Promise<{ winners: Win[] }> {
  "use cache";
  cacheTag("wins");
  cacheLife("minutes");
  try {
    const since = addDays(dayKey(Date.now()), -6);
    const winners = await q<{ user_id: number; won: number; phone: string | null }>(
      `SELECT s.user_id, -SUM(s.house_win) AS won, u.phone FROM game_daily_stats s JOIN users u ON u.id = s.user_id
       WHERE s.day_key >= ? GROUP BY s.user_id, u.phone HAVING SUM(s.house_win) < 0 ORDER BY won DESC LIMIT 10`,
      since,
    );
    return { winners: winners.map((w) => ({ id: `u${w.user_id}`, kind: "win", phone: mask(w.phone), amount: Number(w.won) })) };
  } catch (error) {
    console.error("[public] wins:", error instanceof Error ? error.message : error);
    return { winners: [] };
  }
}

export type TickerItem =
  | { id: string; kind: "note"; text: string }
  | {
      id: string;
      kind: "withdraw" | "deposit" | "wheel" | "shop";
      phone: string;
      /** satang */
      amount: number;
      /** how long it took, when that was quick */
      quick: { unit: "s" | "m"; n: number } | null;
    };

const TICKER_CAP = 18;
const PER_KIND = 8;

/** A query of the ticker; one that fails leaves its kind out instead of the whole ticker. */
async function tickerRows<T>(label: string, run: () => Promise<T[]>): Promise<T[]> {
  try {
    return await run();
  } catch (error) {
    if ((error as { errno?: number }).errno !== 1146) console.error(`[public] ticker ${label}:`, error instanceof Error ? error.message : error);
    return [];
  }
}

/**
 * The home page's ticker: real activity from the hours staff chose (paid withdrawals, QR deposits
 * through live gateways, wheel prizes, points redeemed for credit), the kinds in turn, between the
 * messages staff wrote (back office: ticker page). Simulated members and the gateways' test phones
 * never show, and phones are masked. Nothing is made up.
 */
export async function getTicker(locale: Locale): Promise<TickerItem[]> {
  "use cache";
  cacheTag("wins");
  cacheLife("minutes");
  try {
    const now = Date.now();
    const s = await readSettings();
    const t = s.ticker;
    const since = now - t.hours * 3_600_000;
    const notes: TickerItem[] = liveNotes(tickerNotes(t, s.site), now).map((n) => ({ id: `n-${n.id}`, kind: "note", text: noteText(n, locale) }));
    type Row = { id: number; amount: number; phone: string | null; at: number; took: number | null };
    const [testers, withdrawals, deposits, spins, redeemed] = await Promise.all([
      tickerRows("testers", () => q<{ testers: string | null }>("SELECT testers FROM payment_gateways WHERE testers IS NOT NULL AND testers <> ''")),
      t.withdraw
        ? tickerRows("withdrawals", () =>
            q<Row>(
              `SELECT w.id, w.amount, u.phone, w.reviewed_at AS at, w.reviewed_at - w.created_at AS took
               FROM withdrawals w JOIN users u ON u.id = w.user_id
               WHERE w.status = 'approved' AND w.reviewed_at >= ? AND w.amount >= ? AND u.is_simulated = 0
               ORDER BY w.reviewed_at DESC LIMIT 30`,
              since,
              t.minWithdraw,
            ),
          )
        : [],
      // From the gateway's paid callback to the credit; without one, no time is shown.
      t.deposit
        ? tickerRows("deposits", () =>
            q<Row>(
              `SELECT d.id, d.amount, u.phone, d.reviewed_at AS at,
                 d.reviewed_at - (SELECT MIN(e.received_at) FROM payment_events e
                   WHERE e.gateway_id = d.gateway_id AND e.kind = 'payin' AND e.txn_id = d.gateway_txn_id AND e.status = 'success') AS took
               FROM deposits d JOIN users u ON u.id = d.user_id JOIN payment_gateways g ON g.id = d.gateway_id
               WHERE d.method = 'gateway' AND d.status = 'approved' AND g.mode = 'live' AND d.reviewed_at >= ? AND d.amount >= ? AND u.is_simulated = 0
               ORDER BY d.reviewed_at DESC LIMIT 30`,
              since,
              t.minDeposit,
            ),
          )
        : [],
      t.wheel
        ? tickerRows("wheel", () =>
            q<Row>(
              `SELECT s.id, s.prize AS amount, u.phone, s.created_at AS at, NULL AS took FROM wheel_spins s JOIN users u ON u.id = s.user_id
               WHERE s.created_at >= ? AND s.prize > 0 AND s.prize >= ? AND u.is_simulated = 0 ORDER BY s.created_at DESC LIMIT 30`,
              since,
              t.minReward,
            ),
          )
        : [],
      t.shop
        ? tickerRows("shop", () =>
            q<Row>(
              `SELECT r.id, r.credit AS amount, u.phone, r.created_at AS at, NULL AS took FROM member_redemptions r JOIN users u ON u.id = r.user_id
               WHERE r.created_at >= ? AND r.credit > 0 AND r.credit >= ? AND u.is_simulated = 0 ORDER BY r.created_at DESC LIMIT 30`,
              since,
              t.minReward,
            ),
          )
        : [],
    ]);
    const test = new Set(testers.flatMap((r) => parseTesters(r.testers ?? "") ?? []));
    const items = (rows: Row[], kind: "withdraw" | "deposit" | "wheel" | "shop", prefix: string): TickerItem[] =>
      rows
        .filter((r) => !test.has((r.phone ?? "").replace(/\D/g, "")))
        .slice(0, PER_KIND)
        .map((r) => ({ id: `${prefix}${r.id}`, kind, phone: mask(r.phone), amount: Number(r.amount), quick: r.took === null ? null : quickness(Number(r.took)) }));
    const events = interleave([items(withdrawals, "withdraw", "w"), items(deposits, "deposit", "d"), items(spins, "wheel", "s"), items(redeemed, "shop", "r")], TICKER_CAP);
    return mixNotes(events, notes);
  } catch (error) {
    console.error("[public] ticker:", error instanceof Error ? error.message : error);
    return [];
  }
}

/* ---------- the weekly tournament ---------- */

export interface TournamentBoard {
  week: { key: string; last: string; endsAt: number };
  /** the places as they stand, phones masked; `uid` lets a signed-in member find their own row */
  places: { uid: number; phone: string; bets: number; rank: number; prize: number }[];
}

/**
 * This week's standings in the tournament (null while it is switched off), from the daily stats copied from
 * the daily game figures. Cached for minutes: the figures themselves move every 5 minutes.
 */
export async function getTournamentBoard(): Promise<TournamentBoard | null> {
  "use cache";
  cacheTag("wins");
  cacheLife("minutes");
  try {
    const t = (await readSettings()).activities.tournament;
    if (!t.enabled) return null;
    const week = tournamentWeek(Date.now());
    const rows = await q<{ user_id: number; bets: number | string; phone: string | null }>(
      `SELECT s.user_id, s.bets, u.phone
       FROM (SELECT user_id, SUM(bets) AS bets FROM game_daily_stats WHERE day_key BETWEEN ? AND ?
             GROUP BY user_id HAVING SUM(bets) > 0 AND SUM(bets) >= ? ORDER BY SUM(bets) DESC, user_id LIMIT ?) s
       JOIN users u ON u.id = s.user_id`,
      week.key,
      week.last,
      t.minBets,
      t.prizes.length,
    );
    const places = placings(
      rows.map((r) => ({ userId: Number(r.user_id), bets: Number(r.bets), phone: mask(r.phone) })),
      t,
    );
    return { week, places: places.map((p) => ({ uid: p.userId, phone: p.phone, bets: p.bets, rank: p.rank, prize: p.prize })) };
  } catch (error) {
    console.error("[public] tournament:", error instanceof Error ? error.message : error);
    return null;
  }
}

/* ---------- the game lobby ---------- */

/* ---------- branding ---------- */

export interface Brand {
  /** the site's name in this language; null keeps the built-in wordmark */
  name: string | null;
  tagline: string | null;
  description: string | null;
  /** picture references (src/lib/media-ref) */
  logo: string | null;
  icon: string | null;
  share: string | null;
  /** the logo already spells the name */
  hideName: boolean;
}

const BRAND_FILE = /^brand-[a-z0-9-]{1,34}\.(webp|png)$/;

/** The branding text staff wrote in this language (else its fallback), else the main (Thai) one; null where they wrote none. */
function brandText(v: unknown, locale: Locale): string | null {
  const t = (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {}) as Record<string, unknown>;
  const text = (l: string) => (typeof t[l] === "string" ? (t[l] as string).trim() : "");
  return [...FALLBACK[locale], "th"].map(text).find(Boolean) || null;
}

const readBranding = async () =>
  json.parse<Record<string, unknown>>((await q<{ value: string }>("SELECT `value` FROM settings WHERE `key` = 'branding'"))[0]?.value, {});

/** What staff set on the back office's branding page (settings row "branding"). */
async function readBrand(locale: Locale): Promise<Brand> {
  const b = await readBranding();
  const text = (v: unknown) => brandText(v, locale);
  const picture = (v: unknown) => (isImageRef(v) && !v.startsWith("/") && BRAND_FILE.test(v.slice(v.lastIndexOf("/") + 1)) ? v : null);
  return {
    name: text(b.name),
    tagline: text(b.tagline),
    description: text(b.description),
    logo: picture(b.logo),
    icon: picture(b.icon),
    share: picture(b.share),
    hideName: b.hideName === true,
  };
}

export interface HomeAbout {
  title: string | null;
  /** paragraphs apart by a blank line; "## " starts a subheading, "- " a list item (lib/about-text) */
  text: string | null;
}

/**
 * The text at the foot of the home page that staff wrote on the back office's branding page (what the site is,
 * for visitors and search engines); nulls where they wrote none, and the page shows its own.
 */
export async function getHomeAbout(locale: Locale): Promise<HomeAbout> {
  "use cache";
  cacheTag("settings");
  cacheLife("minutes");
  try {
    const b = await readBranding();
    return { title: brandText(b.homeTitle, locale), text: brandText(b.homeText, locale) };
  } catch (error) {
    console.error("[public] home text:", error instanceof Error ? error.message : error);
    return { title: null, text: null };
  }
}
