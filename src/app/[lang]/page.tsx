import type { Metadata } from "next";
import { ActivityHub } from "@/components/home/activity-hub";
import { JoinOpener } from "@/components/home/join-opener";
import { GameLobby } from "@/components/home/game-lobby";
import { PromoCarousel } from "@/components/home/promo-carousel";
import { JoinCard, MemberWallet, type FirstDepositOffer } from "@/components/home/join-card";
import { NewYearBanner } from "@/components/home/new-year-banner";
import { SectionNav } from "@/components/home/section-nav";
import { SiteAbout } from "@/components/home/site-about";
import { TransferGames } from "@/components/home/transfer-games";
import { WelcomeBack } from "@/components/home/welcome-back";
import { WelcomeQuest } from "@/components/home/welcome-quest";
import { WinTicker } from "@/components/home/win-ticker";
import { WeeklyPodium } from "@/components/home/weekly-podium";
import { Winners } from "@/components/home/winners";
import { languageAlternates, localizePath } from "@/i18n/config";
import { getI18n, getLocale } from "@/i18n/server";
import { pickFirstDepositOffer } from "@/lib/promo-offer";
import { seasonOfTheme } from "@/lib/seasons";
import { SITE } from "@/lib/site";
import { getHomeShelves, getLobby } from "@/server/lobby";
import { getBanners, getHomeAbout, getPromotions, getRecentWins, getSiteInfo, getTicker, getTournamentBoard, type Promotion } from "@/server/public";
import { getThemeId } from "@/server/theme";

/** The offer the top of the page leads with (lib/promo-offer): a first-deposit promotion, else a once-per-member one. */
function firstDepositOffer(promotions: Promotion[]): FirstDepositOffer | null {
  const p = pickFirstDepositOffer(promotions);
  return p ? { percent: p.bonusPercent, maxBonus: p.maxBonus, minDeposit: p.minDeposit, turnoverX: p.turnoverX, withdrawCapX: p.withdrawCapX, withdrawCapMax: p.withdrawCapMax, maxDeposit: p.maxDeposit } : null;
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return { alternates: { canonical: localizePath(locale, "/"), languages: languageAlternates("/") } };
}

export default async function HomePage() {
  const { locale, t } = await getI18n();
  const [banners, wins, providers, site, ticker, board, about, promotions, shelves, theme] = await Promise.all([
    getBanners(locale),
    getRecentWins(),
    getLobby(),
    getSiteInfo(locale),
    getTicker(locale),
    getTournamentBoard(),
    getHomeAbout(locale),
    getPromotions(locale),
    getHomeShelves(),
    getThemeId(),
  ]);
  const brand = site?.brand.name ?? SITE.name;
  return (
    <>
      <h1 className="sr-only">{t("{name} ครบทุกสนาม สล็อต คาสิโน กีฬา ยิงปลา จบในเว็บเดียว", { name: brand })}</h1>
      <JoinOpener />
      {/* The page opens like a game portal: the news under the header, staff's offers, the member's wallet, the app games, the games */}
      <WinTicker items={ticker} />
      {/* Under the New Year theme, the countdown to the new year (then the greeting) */}
      {seasonOfTheme(theme) === "newyear" ? <NewYearBanner /> : null}
      <PromoCarousel banners={banners} />
      <MemberWallet />
      {/* A new member's first steps, one reward at the end */}
      <WelcomeQuest />
      <TransferGames />
      {/* Shortcuts held under the header: the games, the activities (each one straight away), the winners */}
      <SectionNav hasWinners={wins.winners.length >= 3} board={board} />
      <GameLobby providers={providers} picks={shelves.picks} shelves={shelves.shelves} />
      <JoinCard offer={firstDepositOffer(promotions)} providers={providers.length} />
      <Winners winners={wins.winners} />
      <WeeklyPodium board={board} />
      <ActivityHub board={board} tournamentTile={false} />
      <SiteAbout about={about} brand={brand} />
      <WelcomeBack offers={promotions.filter((p) => p.awayDays > 0 && p.bonusPercent > 0)} />
    </>
  );
}
