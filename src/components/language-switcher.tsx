"use client";

import { Check, Languages } from "lucide-react";
import { usePathname } from "next/navigation";
import { useId } from "react";
import { useI18n } from "@/i18n/client";
import { LOCALES, LOCALE_COOKIE, LOCALE_INFO, localizePath, unlocalizePath, type Locale } from "@/i18n/config";
import { cx } from "@/lib/format";
import { useUI } from "@/lib/ui";
import { Sheet } from "./sheet";

/** Name of each language in the current UI language, shown under the native name */
const LANGUAGE_NAMES: Record<Locale, string> = {
  km: "ภาษาเขมร",
  en: "ภาษาอังกฤษ",
};

/** The proxy sends unprefixed URLs to this language from now on. */
function rememberLocale(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * Compact header control: the language icon and the current language in its own script (ខ្មែរ), so a Khmer
 * visitor sees at a glance that the site speaks theirs. English shows its code.
 */
export function LanguageButton() {
  const { locale, t } = useI18n();
  const { openLanguage } = useUI();
  return (
    <button
      type="button"
      onClick={openLanguage}
      aria-label={`${t("เปลี่ยนภาษา")} (${LOCALE_INFO[locale].native})`}
      className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-sm font-semibold text-cream transition-colors hover:bg-velvet-800"
    >
      <Languages className="size-4 text-gold-400" aria-hidden />
      {/* On a narrow phone the header also carries sign-in and sign-up: the globe alone says "language" there */}
      <span lang={locale} className="max-[399px]:sr-only">
        {locale === "en" ? LOCALE_INFO[locale].code : LOCALE_INFO[locale].native}
      </span>
    </button>
  );
}

export function LanguageSheet() {
  const { locale: current, t } = useI18n();
  const { sheet, closeSheet } = useUI();
  const pathname = usePathname();
  const titleId = useId();
  const path = unlocalizePath(pathname);

  return (
    <Sheet open={sheet === "language"} onClose={closeSheet} titleId={titleId} title={t("เลือกภาษา")}>
      <ul className="flex flex-col gap-2">
        {LOCALES.map((locale) => {
          const active = locale === current;
          const name = t(LANGUAGE_NAMES[locale]);
          const native = LOCALE_INFO[locale].native;
          return (
            <li key={locale}>
              {/*
               * A plain link: switching language is a full page load, so the new language arrives server-rendered
               * with its fonts, and the root <html> is never swapped in place.
               */}
              <a
                href={localizePath(locale, path)}
                hrefLang={locale}
                aria-current={active ? "true" : undefined}
                onClick={(event) => {
                  if (active) {
                    event.preventDefault();
                    closeSheet();
                    return;
                  }
                  rememberLocale(locale);
                }}
                className={cx(
                  "flex min-h-16 items-center gap-3 rounded-md border px-3 transition-colors",
                  active
                    ? "border-gold-500 bg-velvet-800"
                    : "border-velvet-700 bg-velvet-850 hover:border-velvet-600 hover:bg-velvet-800",
                )}
              >
                <span
                  aria-hidden
                  className={cx(
                    "grid size-10 shrink-0 place-items-center rounded-full text-xs font-bold tracking-wide",
                    active ? "bg-gold-400 text-gold-ink" : "bg-velvet-950 text-mist",
                  )}
                >
                  {LOCALE_INFO[locale].code}
                </span>
                <span className="min-w-0 flex-1">
                  <span lang={locale} className={cx("block text-lg leading-snug font-semibold", active ? "text-gold-300" : "text-cream")}>
                    {native}
                  </span>
                  {!active && name !== native ? <span className="block text-sm text-mist">{name}</span> : null}
                </span>
                {active ? <Check className="size-5 shrink-0 text-gold-300" aria-hidden /> : null}
              </a>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
