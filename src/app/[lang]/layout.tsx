import type { Metadata, Viewport } from "next";
import { Anuphan, Kanit, Kantumruy_Pro } from "next/font/google";
import { AppHeader } from "@/components/app-header";
import { AppToaster } from "@/components/app-toaster";
import { GamePopupHost } from "@/components/game-popup";
import { BottomNav } from "@/components/bottom-nav";
import { GlobalSheets } from "@/components/global-sheets";
import { InstallBar } from "@/components/install-bar";
import { LoginPopup } from "@/components/login-popup";
import { LiveChatScript } from "@/components/live-chat";
import { ReviewNotices } from "@/components/review-notices";
import { Providers } from "@/components/providers";
import { SiteFooter } from "@/components/site-footer";
import { I18nProvider } from "@/i18n/client";
import { LOCALES, LOCALE_INFO } from "@/i18n/config";
import { getI18n, getMessages } from "@/i18n/server";
import { InAppGate } from "@/components/in-app-gate";
import { OldBrowserNotice } from "@/components/old-browser-notice";
import { INSTALL_INIT_SCRIPT } from "@/lib/install-script";
import { LEGACY_COLORS_SCRIPT } from "@/lib/legacy-colors";
import { OLD_BROWSER_SCRIPT, OLD_BROWSER_STYLE } from "@/lib/old-browser";
import { MEMBER_INIT_SCRIPT } from "@/lib/member-hint";
import { MOTION_INIT_SCRIPT } from "@/lib/motion-script";
import { SITE } from "@/lib/site";
import { SiteInfoProvider } from "@/lib/site-info";
import { artFamilyOf } from "@/lib/theme-art";
import { ArtFamilyProvider } from "@/lib/theme-art-context";
import { ThemeFx } from "@/components/theme-fx";
import { getSiteInfo } from "@/server/public";
import { getThemeId, THEME_BAR } from "@/server/theme";
import "../globals.css";
import { imageSrc } from "@/lib/media-ref";

const anuphan = Anuphan({
  subsets: ["thai", "latin"],
  variable: "--font-anuphan",
  display: "swap",
});

/*
 * The display voice: Kanit, the loopless, sturdy Thai sans players know from game portals. SemiBold sets
 * titles; Bold sets the offer, headline numbers, buttons and the wordmark. No other weights ship.
 */
const kanit = Kanit({
  subsets: ["thai", "latin"],
  weight: ["600", "700"],
  variable: "--font-kanit",
  display: "swap",
});

/*
 * The Khmer face sits behind Anuphan and Kanit (which set the Latin letters and figures) in the font stacks.
 * Kantumruy Pro is the Khmer text face Cambodian phones show every day; Khmer is the site's first language,
 * so it is preloaded.
 */
const khmerText = Kantumruy_Pro({ subsets: ["khmer"], variable: "--font-khmer", display: "swap" });

const fontVariables = [anuphan, kanit, khmerText].map((font) => font.variable).join(" ");

export async function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

export async function generateMetadata(): Promise<Metadata> {
  const { locale, t } = await getI18n();
  // Name, words and pictures staff set on the back office's branding page, over the built-in ones.
  const brand = (await getSiteInfo(locale))?.brand;
  const name = brand?.name ?? SITE.name;
  const icon = imageSrc(brand?.icon, 256);
  const share = imageSrc(brand?.share, 1200);
  return {
    metadataBase: new URL(SITE.url),
    title: {
      default: brand?.name ? (brand.tagline ? `${brand.name} | ${brand.tagline}` : brand.name) : t("{name} | สล็อต คาสิโน กีฬา ครบทุกสนาม จบในเว็บเดียว", { name }),
      template: `%s | ${name}`,
    },
    description:
      brand?.description ??
      t("{name} ครบทุกสนาม จบในเว็บเดียว สล็อต คาสิโน กีฬา การ์ด โป๊กเกอร์ และยิงปลาจากหลายสิบค่าย บัญชีเดียวเล่นได้ทุกค่าย สมัครด้วยเบอร์มือถือ เครดิตเข้าอัตโนมัติ เช็คอินและหมุนกงล้อรับรางวัลทุกวัน สำหรับผู้มีอายุ 18 ปีขึ้นไป", { name }),
    applicationName: name,
    icons: { icon: icon ?? "/brand/icon.png", apple: icon ?? "/brand/apple-icon.png" },
    // Opened from the home screen (see the install bar), the site runs full screen like an app.
    appleWebApp: { capable: true, title: name, statusBarStyle: "black" },
    openGraph: {
      siteName: name,
      // The link preview LINE and Facebook show (shared invite links included): staff's picture, else the built-in one.
      images: [share ?? { url: "/brand/share.jpg", width: 1200, height: 630, alt: name }],
      locale: LOCALE_INFO[locale].ogLocale,
      alternateLocale: LOCALES.filter((other) => other !== locale).map((other) => LOCALE_INFO[other].ogLocale),
      type: "website",
    },
  };
}

/** The phone's browser bar takes the theme's darkest ground. */
export async function generateViewport(): Promise<Viewport> {
  "use cache";
  return { themeColor: THEME_BAR[await getThemeId()], colorScheme: "dark" };
}

export default async function RootLayout({ children }: LayoutProps<"/[lang]">) {
  const { locale, t } = await getI18n();
  const [messages, siteInfo, theme] = await Promise.all([getMessages(locale), getSiteInfo(locale), getThemeId()]);

  return (
    <html lang={locale} className={fontVariables} data-theme={theme} data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        {/* A phone too old to run the site (no cascade layers: iOS before 15.4, Chrome before 99) sees only the notice below */}
        <style dangerouslySetInnerHTML={{ __html: OLD_BROWSER_STYLE }} />
        <script dangerouslySetInnerHTML={{ __html: OLD_BROWSER_SCRIPT }} />
        {/* The theme's colours for iOS 15 Safari (iPhone 6s, 7, SE), which cannot read them; other browsers load nothing */}
        <script dangerouslySetInnerHTML={{ __html: LEGACY_COLORS_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: MOTION_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: INSTALL_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: MEMBER_INIT_SCRIPT }} />
      </head>
      <body>
        <OldBrowserNotice t={t} telegram={siteInfo?.telegram ?? ""} />
        <I18nProvider locale={locale} messages={messages}>
          <InAppGate>
          <SiteInfoProvider value={siteInfo}>
          {/* The icons and painted art in the theme's paint (the same choice as data-theme above) */}
          <ArtFamilyProvider family={artFamilyOf(theme)}>
          <Providers>
            <a href="#main" className="skip-link">
              {t("ข้ามไปยังเนื้อหาหลัก")}
            </a>
            <div className="app-column">
              {/* The theme's moving light, under everything the column holds */}
              <ThemeFx theme={theme} />
              <InstallBar />
              <AppHeader fx={<ThemeFx theme={theme} place="header" />} />
              <main id="main" tabIndex={-1} className="outline-none">
                {children}
              </main>
              <SiteFooter />
              <BottomNav />
            </div>
            <GlobalSheets />
            <ReviewNotices />
            <AppToaster />
            <GamePopupHost />
            <LoginPopup />
          </Providers>
          </ArtFamilyProvider>
          </SiteInfoProvider>
          </InAppGate>
        </I18nProvider>
        <LiveChatScript chat={siteInfo?.liveChat} />
      </body>
    </html>
  );
}
