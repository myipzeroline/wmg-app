import { notFound } from "next/navigation";
import { lang } from "next/root-params";
import { isLocale, localizePath, type Locale } from "./config";
import { translate, translateRich, type Messages, type Vars } from "./translate";
import type { ReactNode } from "react";

const LOADERS: Record<Locale, () => Promise<Messages>> = {
  km: () => import("./messages/km").then((module) => module.default),
  en: () => import("./messages/en").then((module) => module.default),
};

/** Locale of the current request: the [lang] root segment. */
export async function getLocale(): Promise<Locale> {
  const value = await lang();
  if (!isLocale(value)) notFound();
  return value;
}

export async function getMessages(locale: Locale): Promise<Messages> {
  return LOADERS[locale]();
}

/** Translation helpers for Server Components and metadata. */
export async function getI18n() {
  const locale = await getLocale();
  const messages = await getMessages(locale);
  return {
    locale,
    t: (key: string, vars?: Vars) => translate(messages, key, vars),
    rich: (key: string, parts: Readonly<Record<string, ReactNode>>) => translateRich(messages, key, parts),
    href: (path: string) => localizePath(locale, path),
  };
}
