/** Khmer and English only (Cambodia). Messages are still keyed by the Thai source text (translate.tsx). */
export const LOCALES = ["km", "en"] as const;
export type Locale = (typeof LOCALES)[number];

/** Khmer is the default and keeps unprefixed URLs; English lives under /en. */
export const DEFAULT_LOCALE = "km" satisfies Locale;

/** Languages the site once spoke: their addresses (/th/…, /lo/…) lead to the same page in Khmer. */
export const RETIRED_LOCALES = ["th", "lo"] as const;

/** Remembers the visitor's choice; the proxy reads it for unprefixed URLs. */
export const LOCALE_COOKIE = "wmg_locale";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export const LOCALE_INFO: Record<Locale, { native: string; code: string; ogLocale: string }> = {
  km: { native: "ខ្មែរ", code: "KM", ogLocale: "km_KH" },
  en: { native: "English", code: "EN", ogLocale: "en_US" },
};

/** Public URL of an app path in a locale: localizePath("en", "/wallet") -> "/en/wallet" */
export function localizePath(locale: Locale, path: string) {
  if (locale === DEFAULT_LOCALE || path.startsWith("#")) return path;
  if (path === "/") return `/${locale}`;
  if (path.startsWith("/#") || path.startsWith("/?")) return `/${locale}${path.slice(1)}`;
  return `/${locale}${path}`;
}

/** App path of a public pathname: "/en/wallet" -> "/wallet", "/wallet" -> "/wallet" */
export function unlocalizePath(pathname: string) {
  const [, first, ...rest] = pathname.split("/");
  return isLocale(first) ? `/${rest.join("/")}` : pathname;
}

/** hreflang alternates for a page, Khmer doubling as the default for other languages */
export function languageAlternates(path: string) {
  return {
    ...Object.fromEntries(LOCALES.map((locale) => [locale, localizePath(locale, path)])),
    "x-default": localizePath(DEFAULT_LOCALE, path),
  };
}
