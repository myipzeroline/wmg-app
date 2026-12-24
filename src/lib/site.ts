export const SITE = {
  /** The built-in name; the branding page's name, when set, is what screens show. */
  name: "WinMega",
  /** The public address (links in metadata, share text): NEXT_PUBLIC_SITE_URL in .env.local */
  url: process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:4200",
} as const;

/** A Telegram share of `url` with `text` (Telegram shows the link, then the text). */
export function telegramShareUrl(url: string, text: string) {
  return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
}
