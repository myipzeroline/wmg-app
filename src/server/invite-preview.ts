import "server-only";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/i18n/config";
import { getMessages } from "@/i18n/server";
import { translate } from "@/i18n/translate";
import { imageSrc } from "@/lib/media-ref";
import { SITE } from "@/lib/site";
import { getSiteInfo } from "./public";

/*
 * What a chat app shows for a shared invite link (/r/CODE): its link-preview fetcher gets a small page of
 * its own, an invitation with the invite card picture, instead of following the link to the home page's
 * generic preview. People who open the link are sent straight on, as before.
 */

/** Link-preview fetchers of the chat and social apps members share in. In-app browsers (LINE's "Line/…") are people. */
const PREVIEW_BOT =
  /facebookexternalhit|facebot|line-poker|twitterbot|slackbot|telegrambot|whatsapp|discordbot|linkedinbot|pinterest|skypeuripreview|kakaotalk-scrap|vkshare|redditbot|embedly|iframely|applebot|googlebot|bingbot|yandexbot|duckduckbot/i;

export const isPreviewBot = (userAgent: string | null) =>
  !!userAgent && PREVIEW_BOT.test(userAgent);

const escape = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** English fetchers get the invitation in English; everyone else in Khmer. */
function previewLocale(acceptLanguage: string | null): Locale {
  const first = acceptLanguage?.split(",")[0]?.trim().slice(0, 2).toLowerCase();
  return isLocale(first) ? first : DEFAULT_LOCALE;
}

export async function invitePreviewPage(
  code: string,
  acceptLanguage: string | null,
): Promise<string> {
  const locale = previewLocale(acceptLanguage);
  const [messages, site] = await Promise.all([
    getMessages(locale),
    getSiteInfo(locale),
  ]);
  const t = (key: string, vars?: Record<string, string | number>) =>
    translate(messages, key, vars);
  const brand = site?.brand.name ?? SITE.name;
  const base = SITE.url.replace(/\/$/, "");
  const home = `${base}${locale === DEFAULT_LOCALE ? "/" : `/${locale}`}?join=1`;
  // Staff's own share picture (a new logo) wins over the built-in one.
  const own = imageSrc(site?.brand.share, 1200);
  const image = own
    ? own.startsWith("http")
      ? own
      : `${base}${own}`
    : `${base}/brand/share.jpg`;
  const title = t("เพื่อนชวนคุณมาเล่น {brand}", { brand });
  const description = t("ครบทุกสนาม จบในเว็บเดียว สล็อต คาสิโน กีฬา สมัครด้วยเบอร์มือถือ เข้าเล่นได้ทันที");
  const meta = [
    ["og:type", "website"],
    ["og:site_name", brand],
    ["og:title", title],
    ["og:description", description],
    ["og:url", `${base}/r/${code}`],
    ["og:image", image],
    ...(own
      ? []
      : [
          ["og:image:width", "1200"],
          ["og:image:height", "630"],
        ]),
    ["og:image:alt", title],
  ];
  return [
    "<!doctype html>",
    `<html lang="${locale}"><head><meta charset="utf-8">`,
    `<title>${escape(title)}</title>`,
    `<meta name="description" content="${escape(description)}">`,
    `<meta name="robots" content="noindex">`,
    ...meta.map(
      ([property, content]) =>
        `<meta property="${property}" content="${escape(content)}">`,
    ),
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${escape(title)}">`,
    `<meta name="twitter:image" content="${escape(image)}">`,
    `</head><body><a href="${escape(home)}">${escape(t("สมัครฟรี"))}</a></body></html>`,
  ].join("\n");
}
