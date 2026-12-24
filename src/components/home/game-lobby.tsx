"use client";

import { ChevronRight, Heart, Loader2, Search, Wrench, X } from "lucide-react";
import Image from "next/image";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { useI18n } from "@/i18n/client";
import { cx } from "@/lib/format";
import { optimisable } from "@/lib/game-images";
import { CATEGORIES, searchKey } from "@/lib/game-products";
import { refreshMember, useAppState } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { favoriteGameAction, launchGameAction, lobbyGamesAction, myGamesAction, searchGamesAction } from "@/server/actions";
import type { FoundGame, LobbyCategory, LobbyGame, LobbyProvider, ProviderShelf } from "@/server/lobby";
import { GameIcon, type GameIconName } from "../game-icon";
import { Picture } from "../picture";
import { SectionHeading } from "../section-heading";
import { Sheet } from "../sheet";

/**
 * The game lobby: AMB SuperAPI's providers under round category buttons, three to a row, and rows of
 * games. A provider opens its games in a sheet. Search finds providers and games by name. Guests browse
 * everything; opening a game asks them to sign in. Games open in this tab, at the address AMB gives; the
 * game's exit button leads back here. Games play with the member's main balance itself (seamless wallet).
 */

/** Every tab but lottery, which the site does not offer (server/lobby.ts). */
const LOBBY_TABS = CATEGORIES.filter((c): c is LobbyCategory => c !== "lotto");

/**
 * Each tab's icon, and the hue its tiles are lit with (a provider or game without a picture shows it).
 * Casino is the roulette, cards the dealer showing her aces, poker the aces on a stack of chips.
 */
const TABS: Record<LobbyCategory, { label: string; icon: GameIconName; hue: number }> = {
  slot: { label: "สล็อต", icon: "slot-machine", hue: 85 },
  casino: { label: "คาสิโน", icon: "casino", hue: 315 },
  sport: { label: "กีฬา", icon: "sport", hue: 150 },
  card: { label: "การ์ด", icon: "card", hue: 330 },
  poker: { label: "โป๊กเกอร์", icon: "poker", hue: 285 },
  fishing: { label: "ยิงปลา", icon: "fishing", hue: 215 },
};

const tint = (category: LobbyCategory) => ({ "--h": TABS[category].hue }) as CSSProperties;

/** Matches the server's SEARCH_MIN: one letter would find nearly everything. */
const SEARCH_MIN = 2;
/** Games drawn at a time in a provider's sheet (Pragmatic alone lists 738). */
const PAGE = 60;

/** Pragmatic names its games by code ("vs20sugarrushx"): the readable part, "Sugarrushx". */
function prettyCode(code: string) {
  const s = code.replace(/^vs(ways)?\d*/i, "").replace(/[_-]+/g, " ").trim() || code;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** A tile is a third of a phone's width, or 9.5rem on a wider screen (the lobby's grid). */
const TILE_SIZES = "(max-width: 30rem) 31vw, 9.5rem";

/**
 * A provider's own picture, from its own servers. From a host the image optimiser knows (game-images.ts)
 * it comes as a small WebP the tile's size; from any other, as it is. Some refuse this site (Pragmatic
 * answers 435 from Thailand): a picture that fails is taken away, so the tile's own art shows, including
 * one that failed before the page came alive.
 */
function RemoteImage({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  const gone = (el: HTMLImageElement | null) => {
    if (el?.complete && el.naturalWidth === 0) setFailed(true);
  };
  return optimisable(src) ? (
    <Image src={src} alt="" fill sizes={TILE_SIZES} draggable={false} ref={gone} onError={() => setFailed(true)} className="object-cover" />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      ref={gone}
      onError={() => setFailed(true)}
      className="absolute inset-0 size-full object-cover"
    />
  );
}

/** A provider without a picture of its own wears its name, set like a logo. */
function Wordmark({ name }: { name: string }) {
  const size = name.length <= 4 ? "text-[1.375rem]" : name.length <= 9 ? "text-[1.0625rem]" : name.length <= 14 ? "text-[0.9375rem]" : "text-[0.8125rem]";
  return (
    <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-2.5 text-center">
      <span className={cx("line-clamp-3 font-display font-bold tracking-[0.03em] break-words text-balance text-cream uppercase", size)} style={{ lineHeight: 1.05 }}>
        {name}
      </span>
      <span className="h-0.5 w-6 rounded-full bg-gold-400" />
    </span>
  );
}

type Launcher = {
  busy: string | null;
  start: (productId: string, gameCode: string) => void;
};

/**
 * Opens a game: guests are asked to sign in; members play it in a tab of its own. The tab is opened on
 * the tap itself and given the address once it arrives (a browser blocks a tab opened any later). With
 * no tab to be had (blocked, or the site running as an app from the home screen) the game takes this page.
 */
function useLauncher(): Launcher {
  const { t, locale } = useI18n();
  const { member } = useAppState();
  const { openAuth } = useUI();
  const [busy, setBusy] = useState<string | null>(null);
  const played = useRef(false);

  useEffect(() => {
    // Back from a game through the browser's back button: the page comes back as it was left, spinner and all.
    const restored = (e: PageTransitionEvent) => {
      if (e.persisted) setBusy(null);
    };
    // Back from the game's tab: show what is left of the balance (seamless wallet).
    const returned = () => {
      if (played.current && document.visibilityState === "visible") void refreshMember();
    };
    window.addEventListener("pageshow", restored);
    document.addEventListener("visibilitychange", returned);
    return () => {
      window.removeEventListener("pageshow", restored);
      document.removeEventListener("visibilitychange", returned);
    };
  }, []);

  const start = (productId: string, gameCode: string) => {
    if (busy) return;
    if (!member) {
      toast(t("เข้าสู่ระบบก่อน แล้วเข้าเล่นได้เลย"));
      openAuth("login");
      return;
    }
    setBusy(`${productId}:${gameCode}`);
    const app = window.matchMedia("(display-mode: standalone)").matches;
    const tab = app ? null : window.open("", "_blank");
    if (tab) {
      tab.opener = null;
      // The page's own ground (the theme's darkest velvet), read here: the new tab has none of our styles.
      const ground = getComputedStyle(document.documentElement).backgroundColor || "#100b20";
      tab.document.body.style.cssText = `background:${ground};color:#fff;font:16px sans-serif;text-align:center;padding-top:40vh`;
      tab.document.body.textContent = t("กำลังเข้าเล่น");
    }
    const failed = (message: string) => {
      tab?.close();
      toast.error(message);
    };
    launchGameAction({ productId, gameCode, lang: locale }).then(
      (r) => {
        setBusy(null);
        if (r.ok) {
          played.current = true;
          if (tab && !tab.closed) tab.location.replace(r.data.url);
          else window.location.assign(r.data.url);
          return;
        }
        if (r.login) {
          tab?.close();
          openAuth("login");
        } else failed(t(r.message, r.vars));
      },
      () => {
        setBusy(null);
        failed(t("เชื่อมต่อไม่สำเร็จ ลองใหม่อีกครั้ง"));
      },
    );
  };
  return { busy, start };
}

type MyGames = { recent: FoundGame[]; favorites: FoundGame[] };

/** The signed-in member's favourites, for every game tile's heart; null for a guest. */
type Favorites = { has: (productId: string, code: string) => boolean; toggle: (game: FoundGame) => void };
const FavoritesContext = createContext<Favorites | null>(null);

const keyOf = (productId: string, code: string) => `${productId}:${code}`;

/**
 * The signed-in member's own games, from the database (member-games): the ones they opened last and their
 * favourites. Asked again whenever the page comes back into view (back from a game's tab, the game just played
 * goes to the front). A heart changes at once and is put right if the server says no.
 */
function useMyGames(): { mine: MyGames | null; favorites: Favorites | null } {
  const { t } = useI18n();
  const { member } = useAppState();
  const memberId = member?.id ?? null;
  const [mine, setMine] = useState<{ memberId: number; games: MyGames } | null>(null);

  const reload = useCallback((id: number) => {
    myGamesAction().then(
      (r) => {
        // Null until the database keeps members' games: no rows, and no hearts to press
        if (r.ok && r.data) setMine({ memberId: id, games: r.data });
      },
      () => {},
    );
  }, []);

  useEffect(() => {
    if (memberId === null) return;
    reload(memberId);
    const back = () => {
      if (document.visibilityState === "visible") reload(memberId);
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [memberId, reload]);

  // What another member (or a guest) had stays out of sight
  const games = memberId !== null && mine?.memberId === memberId ? mine.games : null;
  if (memberId === null || games === null) return { mine: null, favorites: null };
  const keys = new Set(games.favorites.map((g) => keyOf(g.productId, g.code)));
  const toggle = (game: FoundGame) => {
    const key = keyOf(game.productId, game.code);
    const on = !keys.has(key);
    setMine((m) =>
      m && m.memberId === memberId
        ? { ...m, games: { ...m.games, favorites: on ? [game, ...m.games.favorites] : m.games.favorites.filter((g) => keyOf(g.productId, g.code) !== key) } }
        : m,
    );
    favoriteGameAction({ productId: game.productId, gameCode: game.code, on }).then(
      (r) => {
        if (r.ok) toast.success(t(on ? "เพิ่มในเกมส์โปรดแล้ว" : "เอาออกจากเกมส์โปรดแล้ว"));
        else toast.error(t(r.message, r.vars));
        reload(memberId);
      },
      () => {
        toast.error(t("เชื่อมต่อไม่สำเร็จ ลองใหม่อีกครั้ง"));
        reload(memberId);
      },
    );
  };
  return { mine: games, favorites: { has: (productId, code) => keys.has(keyOf(productId, code)), toggle } };
}

/** Providers shown at first under a category; the rest open with "see all". */
const FIRST_PROVIDERS = 9;

/**
 * The games on the home page, laid out like a game portal: the kinds of game as a row of round buttons,
 * the chosen kind's card and its providers, then rows of games (recommended, and the first providers'
 * own best-ranked games) that scroll sideways. Every provider and every "see all" opens the same sheet of
 * that provider's games.
 */
export function GameLobby({ providers, picks, shelves }: { providers: LobbyProvider[]; picks: FoundGame[]; shelves: ProviderShelf[] }) {
  const titleId = useId();
  const tabsId = useId();
  const { t } = useI18n();
  const launcher = useLauncher();
  const { mine, favorites } = useMyGames();
  // Only the kinds with a provider in them (AMB has no fishing provider of its own, for one), in the usual order.
  const filled = LOBBY_TABS.filter((c) => providers.some((p) => p.category === c));
  const tabs: readonly LobbyCategory[] = filled.length > 0 ? filled : LOBBY_TABS;
  const [tab, setTab] = useState<LobbyCategory>(() => tabs[0] ?? "slot");
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [sheet, setSheet] = useState<{ provider: LobbyProvider; open: boolean } | null>(null);
  const [games, setGames] = useState<Record<string, LobbyGame[] | "failed">>({});
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const searching = searchKey(query).length >= SEARCH_MIN;
  const list = providers.filter((p) => p.category === tab);
  const shown = showAll ? list : list.slice(0, FIRST_PROVIDERS);
  const tabGames = list.reduce((sum, p) => sum + p.games, 0);
  const byId = new Map(providers.map((p) => [p.id, p]));

  const loadGames = (p: LobbyProvider) => {
    if (games[p.id] && games[p.id] !== "failed") return;
    lobbyGamesAction(p.id).then(
      (r) => setGames((all) => ({ ...all, [p.id]: r.ok ? r.data.games : "failed" })),
      () => setGames((all) => ({ ...all, [p.id]: "failed" })),
    );
  };

  const choose = (p: LobbyProvider) => {
    if (p.maintenance) return;
    setSheet({ provider: p, open: true });
    loadGames(p);
  };

  const pick = (c: LobbyCategory) => {
    setTab(c);
    setShowAll(false);
  };

  // Left and right (or Home and End) move between the kinds, as in any tab list.
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = tabs.indexOf(tab);
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const i = (next + tabs.length) % tabs.length;
    pick(tabs[i]);
    tabRefs.current[i]?.focus();
  };

  const categoryOf = (id: string): LobbyCategory => byId.get(id)?.category ?? "slot";
  return (
    <FavoritesContext.Provider value={favorites}>
      <section id="games" aria-labelledby={titleId} className="scroll-mt-32 pt-5">
        {/* The games' signboard (as on the sister site): the pavilion in the theme's paint, every provider and game counted */}
        <div className="mb-3 px-4">
          <SectionHeading
            id={titleId}
            art="palace"
            aside={
              providers.length > 0 ? (
                <span className="text-sm text-mist tabular-nums">
                  {t("{providers} ค่าย · {games} เกมส์", { providers: providers.length, games: providers.reduce((n, p) => n + p.games, 0).toLocaleString("en-US") })}
                </span>
              ) : undefined
            }
          >
            {t("รวมทุกค่าย")}
          </SectionHeading>
        </div>

        {/* The member's own games first: back to the one they played last, or a favourite, in one tap */}
        {mine && mine.recent.length > 0 ? (
          <GameRow title={t("เล่นล่าสุด")} icon="slot-machine" games={mine.recent} launcher={launcher} categoryOf={categoryOf} className="pt-1 pb-4" />
        ) : null}
        {mine && mine.favorites.length > 0 ? (
          <GameRow title={t("เกมส์โปรด")} icon="crown" games={mine.favorites} launcher={launcher} categoryOf={categoryOf} className="pt-1 pb-4" />
        ) : null}

        {providers.length === 0 ? (
          <p className="panel mx-4 px-5 py-9 text-center leading-relaxed text-pretty text-mist">{t("กำลังเตรียมห้องเล่น อีกสักครู่กลับมาใหม่นะ")}</p>
        ) : (
          <>
            {/* The kinds of game, a row of round buttons filling the width */}
            <div role="tablist" aria-label={t("หมวดหมู่")} onKeyDown={onTabKey} className="cat-rail no-scrollbar">
              {tabs.map((c, i) => (
                <button
                  key={c}
                  ref={(el) => {
                    tabRefs.current[i] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`${tabsId}-${c}`}
                  aria-selected={c === tab}
                  aria-controls={`${tabsId}-panel`}
                  tabIndex={c === tab ? 0 : -1}
                  onClick={() => pick(c)}
                  className="cat-chip"
                >
                  <span className="cat-disc">
                    {/* The kind's painted icon, in the theme's paint */}
                    <GameIcon name={TABS[c].icon} size={44} className="cat-icon" />
                  </span>
                  {t(TABS[c].label)}
                </button>
              ))}
            </div>

            <div role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-${tab}`} className="px-4">
              {/* The chosen kind's card, lit in its own hue, with its piece on the right; it slides in on a change */}
              <div key={tab} style={tint(tab)} className="kind-card mt-3 flex min-h-[6.5rem] items-center justify-between gap-3 overflow-hidden py-4 pr-3 pl-5">
                <div className="min-w-0">
                  <p className="font-display text-[1.75rem] leading-tight text-cream [&:lang(km)]:leading-[1.45]">{t(TABS[tab].label)}</p>
                  <p className="mt-1 text-sm text-mist tabular-nums">{t("{providers} ค่าย · {games} เกมส์", { providers: list.length, games: tabGames.toLocaleString("en-US") })}</p>
                </div>
                <span className="kind-seal" aria-hidden>
                  <GameIcon name={TABS[tab].icon} size={64} className="size-16" />
                </span>
              </div>

              <div className="mt-4">
                <SearchField value={query} onChange={setQuery} />
              </div>

              {searching ? (
                <SearchResults query={query} launcher={launcher} onChoose={choose} categoryOf={new Map(providers.map((p) => [p.id, p.category]))} />
              ) : list.length === 0 ? (
                <p className="panel mt-4 px-3 py-10 text-center text-sm text-mist">{t("หมวดนี้ยังไม่มีค่าย")}</p>
              ) : (
                <>
                  <ul className="mt-4 grid grid-cols-3 gap-x-2.5 gap-y-4">
                    {shown.map((p) => (
                      <li key={p.id}>
                        <ProviderCard provider={p} busy={launcher.busy === `${p.id}:`} onOpen={() => choose(p)} />
                      </li>
                    ))}
                  </ul>
                  {list.length > FIRST_PROVIDERS ? (
                    <button type="button" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll} className="btn btn-outline mt-5 w-full">
                      {showAll ? t("ย่อรายการ") : t("ดูทั้งหมด {n} ค่าย", { n: list.length })}
                    </button>
                  ) : null}
                </>
              )}
            </div>
          </>
        )}
      </section>

      {/* Rows of games that scroll sideways: a mix from the first providers, then each of them on its own */}
      {picks.length > 0 ? <GameRow title={t("เกมส์แนะนำ")} icon="fire" games={picks} launcher={launcher} categoryOf={categoryOf} /> : null}
      {shelves.map((shelf) => (
        <GameRow
          key={shelf.provider.id}
          title={shelf.provider.name}
          provider={shelf.provider}
          games={shelf.games.map((g) => ({ ...g, productId: shelf.provider.id, provider: shelf.provider.name }))}
          launcher={launcher}
          categoryOf={() => shelf.provider.category}
          onSeeAll={() => choose(shelf.provider)}
        />
      ))}

      <Sheet open={!!sheet?.open} onClose={() => setSheet((s) => (s ? { ...s, open: false } : s))} title={sheet?.provider.name ?? ""} titleId={`${titleId}-sheet`} full>
        {sheet ? (
          <ProviderGames
            key={sheet.provider.id}
            provider={sheet.provider}
            games={games[sheet.provider.id]}
            launcher={launcher}
            onRetry={() => {
              setGames((all) => {
                const rest = { ...all };
                delete rest[sheet.provider.id];
                return rest;
              });
              lobbyGamesAction(sheet.provider.id).then(
                (r) => setGames((all) => ({ ...all, [sheet.provider.id]: r.ok ? r.data.games : "failed" })),
                () => setGames((all) => ({ ...all, [sheet.provider.id]: "failed" })),
              );
            }}
          />
        ) : null}
      </Sheet>
    </FavoritesContext.Provider>
  );
}

/** A row of games under a title, scrolling sideways; a provider's row offers all its games in the sheet. */
function GameRow({
  title,
  icon,
  provider,
  games,
  launcher,
  categoryOf,
  onSeeAll,
  className,
}: {
  title: string;
  icon?: GameIconName;
  provider?: LobbyProvider;
  games: FoundGame[];
  launcher: Launcher;
  categoryOf: (productId: string) => LobbyCategory;
  onSeeAll?: () => void;
  /** its spacing, when not the rows' usual space above */
  className?: string;
}) {
  const { t } = useI18n();
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={className ?? "pt-8"}>
      <div className="flex items-center justify-between gap-3 px-4">
        <h2 id={titleId} className="flex min-w-0 items-center gap-2 font-display text-[1.3125rem] leading-tight text-cream">
          {provider?.image ? (
            <span className="relative size-8 shrink-0 overflow-hidden rounded-lg shadow-[inset_0_0_0_1px_oklch(1_0_0/0.12)]">
              <Picture src={provider.image} cdnWidth={96} alt="" fill sizes="2rem" className={provider.imageFit === "contain" ? "object-contain p-0.5" : "object-cover"} />
            </span>
          ) : icon ? (
            <GameIcon name={icon} size={28} className="size-7 shrink-0" />
          ) : null}
          <span className="truncate">{title}</span>
        </h2>
        {onSeeAll ? (
          <button type="button" onClick={onSeeAll} aria-haspopup="dialog" className="flex min-h-11 shrink-0 items-center gap-0.5 text-sm font-semibold text-gold-300 hover:text-gold-200">
            {t("ดูทั้งหมด")}
            <ChevronRight className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
      <ul className="no-scrollbar mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-1">
        {games.map((g) => (
          <li key={`${g.productId}:${g.code}`} className="w-[6.75rem] shrink-0 snap-start">
            <GameTile game={g} productId={g.productId} provider={provider ? undefined : g.provider} category={categoryOf(g.productId)} launcher={launcher} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function SearchField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const { t } = useI18n();
  return (
    <label className="relative block">
      <span className="sr-only">{placeholder ?? t("ค้นหาเกมส์หรือค่าย")}</span>
      <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-gold-400" aria-hidden />
      <input
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        maxLength={60}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? t("ค้นหาเกมส์หรือค่าย")}
        className="lobby-search field-input field-game pr-12 pl-12"
      />
      {value ? (
        <button type="button" onClick={() => onChange("")} aria-label={t("ล้างคำค้นหา")} className="absolute top-1/2 right-1 grid size-11 -translate-y-1/2 place-items-center rounded-full text-mist hover:text-cream">
          <X className="size-5" aria-hidden />
        </button>
      ) : null}
    </label>
  );
}

/** A tile covered while something happens to it: closed for maintenance, or on its way to the game. */
function TileNotice({ children, tone }: { children: ReactNode; tone: "gold" | "cream" }) {
  return (
    <span className={cx("absolute inset-0 z-[2] flex flex-col items-center justify-center gap-1 bg-velvet-950/75 px-1 text-center text-xs leading-tight font-semibold", tone === "gold" ? "text-gold-300" : "text-cream")}>
      {children}
    </span>
  );
}

function ProviderCard({ provider: p, busy, onOpen }: { provider: LobbyProvider; busy: boolean; onOpen: () => void }) {
  const { t } = useI18n();
  return (
    <button type="button" onClick={onOpen} disabled={p.maintenance} aria-busy={busy || undefined} className="provider-card">
      <span className={cx("game-art aspect-square", p.maintenance && "grayscale")} style={tint(p.category)}>
        {/* The tile's own art: what shows until (or unless) a picture covers it */}
        <Wordmark name={p.name} />
        {p.image ? (
          // An icon fills the tile; a wide logo is shown whole on the tile's own art.
          <Picture src={p.image} cdnWidth={320} alt="" fill sizes={TILE_SIZES} className={p.imageFit === "contain" ? "object-contain p-2" : "object-cover"} />
        ) : p.cover ? (
          <RemoteImage src={p.cover} />
        ) : null}
        {p.maintenance ? (
          <TileNotice tone="gold">
            <Wrench className="size-4" aria-hidden />
            {t("ปิดปรับปรุง")}
          </TileNotice>
        ) : busy ? (
          <TileNotice tone="cream">
            <Loader2 className="size-5 animate-spin" aria-hidden />
            {t("กำลังเข้าเล่น")}
          </TileNotice>
        ) : null}
      </span>
      <span className="mt-2 block truncate text-[0.8125rem] leading-tight font-semibold text-cream">{p.name}</span>
      <span className="mt-1 block truncate text-xs leading-tight text-dust tabular-nums">
        {p.hasGames ? t("{n} เกมส์", { n: p.games.toLocaleString("en-US") }) : t("เข้าเล่นได้ทันที")}
      </span>
    </button>
  );
}

function GameTile({ game, productId, provider, category, launcher }: { game: LobbyGame; productId: string; provider?: string; category: LobbyCategory; launcher: Launcher }) {
  const { t } = useI18n();
  const favorites = useContext(FavoritesContext);
  const busy = launcher.busy === `${productId}:${game.code}`;
  const name = game.name !== game.code ? game.name : prettyCode(game.code);
  const fav = favorites?.has(productId, game.code) ?? false;
  return (
    <div className="relative">
      <button type="button" onClick={() => launcher.start(productId, game.code)} aria-busy={busy || undefined} className="game-tile group">
        <span className="game-art aspect-square" style={tint(category)}>
          <span className="absolute inset-0 grid place-items-center">
            <GameIcon name={TABS[category].icon} size={40} className="size-10 opacity-90" />
          </span>
          {game.image ? <RemoteImage src={game.image} /> : null}
          {busy ? (
            <TileNotice tone="cream">
              <Loader2 className="size-6 animate-spin text-gold-300" aria-label={t("กำลังเข้าเล่น")} />
            </TileNotice>
          ) : null}
        </span>
        <span className="mt-1.5 line-clamp-2 text-xs leading-snug text-mist group-hover:text-cream">{name}</span>
        {provider ? <span className="mt-0.5 block truncate text-xs leading-tight text-dust">{provider}</span> : null}
      </button>
      {/* For a member: the heart that keeps the game in their favourites (a row of its own on the home page) */}
      {favorites ? (
        <button
          type="button"
          aria-pressed={fav}
          aria-label={t(fav ? "เอา {name} ออกจากเกมส์โปรด" : "เพิ่ม {name} ในเกมส์โปรด", { name })}
          onClick={() => favorites.toggle({ ...game, productId, provider: provider ?? "" })}
          className="fav-toggle"
        >
          <Heart aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

/** A provider's games in its sheet, with a filter of their own. */
function ProviderGames({ provider, games, launcher, onRetry }: { provider: LobbyProvider; games: LobbyGame[] | "failed" | undefined; launcher: Launcher; onRetry: () => void }) {
  const { t } = useI18n();
  const [filter, setFilter] = useState("");
  const [shown, setShown] = useState(PAGE);
  if (games === "failed") {
    return (
      <div className="py-10 text-center">
        <p className="text-mist">{t("โหลดรายชื่อเกมส์ไม่สำเร็จ")}</p>
        <button type="button" onClick={onRetry} className="btn btn-outline mt-4">
          {t("ลองใหม่")}
        </button>
      </div>
    );
  }
  if (!games) {
    return (
      <div className="grid grid-cols-3 gap-x-2.5 gap-y-4" aria-busy="true" aria-label={t("กำลังโหลดเกมส์")}>
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className="aspect-square animate-pulse rounded-md bg-velvet-800" />
        ))}
      </div>
    );
  }
  const key = searchKey(filter);
  const matching = key ? games.filter((g) => searchKey(`${g.name} ${g.code}`).includes(key)) : games;
  return (
    <div>
      <SearchField value={filter} onChange={(v) => (setFilter(v), setShown(PAGE))} placeholder={t("ค้นหาเกมส์ในค่ายนี้")} />
      <p className="mt-3 mb-3 text-xs text-dust tabular-nums" aria-live="polite">
        {key ? t("พบ {n} เกมส์", { n: matching.length.toLocaleString("en-US") }) : t("{n} เกมส์", { n: games.length.toLocaleString("en-US") })}
      </p>
      {matching.length === 0 ? (
        <p className="py-8 text-center text-mist">{t("ไม่พบเกมส์ที่ค้นหา")}</p>
      ) : (
        <ul className="grid grid-cols-3 gap-x-2.5 gap-y-4">
          {matching.slice(0, shown).map((g) => (
            <li key={g.code}>
              <GameTile game={g} productId={provider.id} category={provider.category} launcher={launcher} />
            </li>
          ))}
        </ul>
      )}
      {matching.length > shown ? (
        <button type="button" onClick={() => setShown((n) => n + PAGE)} className="btn btn-outline mt-5 w-full">
          {t("ดูเพิ่มอีก {n} เกมส์", { n: Math.min(PAGE, matching.length - shown) })}
        </button>
      ) : null}
    </div>
  );
}

type Found = { key: string; providers: LobbyProvider[]; games: FoundGame[]; error: string | null };

/** What the lobby's search found, asked a moment after typing stops. */
function SearchResults({ query, launcher, onChoose, categoryOf }: { query: string; launcher: Launcher; onChoose: (p: LobbyProvider) => void; categoryOf: ReadonlyMap<string, LobbyCategory> }) {
  const { t } = useI18n();
  const key = searchKey(query);
  const [found, setFound] = useState<Found | null>(null);

  useEffect(() => {
    let stale = false;
    const timer = window.setTimeout(() => {
      searchGamesAction(key).then(
        (r) => {
          if (!stale) setFound(r.ok ? { key, ...r.data, error: null } : { key, providers: [], games: [], error: t(r.message, r.vars) });
        },
        () => {
          if (!stale) setFound({ key, providers: [], games: [], error: t("เชื่อมต่อไม่สำเร็จ ลองใหม่อีกครั้ง") });
        },
      );
    }, 250);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [key, t]);

  const ready = found?.key === key ? found : null;
  return (
    <div className="mt-5" aria-live="polite">
      {!ready ? (
        <p className="flex items-center justify-center gap-2 py-10 text-mist">
          <Loader2 className="size-5 animate-spin" aria-hidden />
          {t("กำลังค้นหา")}
        </p>
      ) : ready.error ? (
        <p className="py-10 text-center text-coral">{ready.error}</p>
      ) : ready.providers.length === 0 && ready.games.length === 0 ? (
        <p className="py-10 text-center text-pretty text-mist">{t("ไม่พบเกมส์หรือค่ายที่ตรงกับ “{q}”", { q: query.trim() })}</p>
      ) : (
        <>
          {ready.providers.length > 0 ? (
            <>
              <p className="mb-3 font-display text-lg leading-tight text-cream">{t("ค่าย")}</p>
              <ul className="mb-7 grid grid-cols-3 gap-x-2.5 gap-y-4">
                {ready.providers.map((p) => (
                  <li key={p.id}>
                    <ProviderCard provider={p} busy={launcher.busy === `${p.id}:`} onOpen={() => onChoose(p)} />
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {ready.games.length > 0 ? (
            <>
              <p className="mb-3 font-display text-lg leading-tight text-cream">{t("เกมส์")}</p>
              <ul className="grid grid-cols-3 gap-x-2.5 gap-y-4">
                {ready.games.map((g) => (
                  <li key={`${g.productId}:${g.code}`}>
                    <GameTile game={g} productId={g.productId} provider={g.provider} category={categoryOf.get(g.productId) ?? "slot"} launcher={launcher} />
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
