export const LOCALES = ["th", "en", "lo", "km"] as const;
export type Locale = (typeof LOCALES)[number];

/** Thai is the default and keeps unprefixed URLs; the others live under /en, /lo and /km. */
export const DEFAULT_LOCALE = "th" satisfies Locale;

/** Remembers the visitor's choice; the proxy reads it for unprefixed URLs. */
export const LOCALE_COOKIE = "wmg_locale";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export const LOCALE_INFO: Record<Locale, { native: string; code: string; ogLocale: string }> = {
  th: { native: "ไทย", code: "TH", ogLocale: "th_TH" },
  en: { native: "English", code: "EN", ogLocale: "en_US" },
  lo: { native: "ລາວ", code: "LO", ogLocale: "lo_LA" },
  km: { native: "ខ្មែរ", code: "KM", ogLocale: "km_KH" },
};

/** Public URL of an app path in a locale: localizePath("lo", "/wallet") -> "/lo/wallet" */
export function localizePath(locale: Locale, path: string) {
  if (locale === DEFAULT_LOCALE || path.startsWith("#")) return path;
  if (path === "/") return `/${locale}`;
  if (path.startsWith("/#") || path.startsWith("/?")) return `/${locale}${path.slice(1)}`;
  return `/${locale}${path}`;
}

/** App path of a public pathname: "/lo/wallet" -> "/wallet", "/wallet" -> "/wallet" */
export function unlocalizePath(pathname: string) {
  const [, first, ...rest] = pathname.split("/");
  return isLocale(first) ? `/${rest.join("/")}` : pathname;
}

/** hreflang alternates for a page, Thai doubling as the default for other languages */
export function languageAlternates(path: string) {
  return {
    ...Object.fromEntries(LOCALES.map((locale) => [locale, localizePath(locale, path)])),
    "x-default": localizePath(DEFAULT_LOCALE, path),
  };
}
