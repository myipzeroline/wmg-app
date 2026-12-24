import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_LOCALE, LOCALE_COOKIE, RETIRED_LOCALES, isLocale, type Locale } from "@/i18n/config";

/**
 * A saved choice wins (Khmer or English); everyone else starts in Khmer. Many players keep their phones in
 * English, so English is never guessed.
 */
function preferredLocale(request: NextRequest): Locale {
  const saved = request.cookies.get(LOCALE_COOKIE)?.value;
  return isLocale(saved) ? saved : DEFAULT_LOCALE;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const segment = pathname.split("/")[1];

  // /km/... is only the internal address of the Khmer pages, and the Thai and Lao pages are no more
  // (/th/..., /lo/...): visitors get the clean URL, in Khmer unless they chose English.
  if (segment === DEFAULT_LOCALE || (RETIRED_LOCALES as readonly string[]).includes(segment)) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice(DEFAULT_LOCALE.length + 1) || "/";
    return NextResponse.redirect(url, 308);
  }

  if (isLocale(segment)) return NextResponse.next();

  const locale = preferredLocale(request);
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  return locale === DEFAULT_LOCALE ? NextResponse.rewrite(url) : NextResponse.redirect(url);
}

export const config = {
  // Pages only: skip Next internals, API routes, referral links (/r/CODE), campaign links (/c/CODE) and files
  // such as /brand/icon.png
  matcher: ["/((?!_next|api|r/|c/|.*\\..*).*)"],
};
