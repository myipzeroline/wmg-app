export const SITE = {
  /** The built-in name; the branding page's name, when set, is what screens show. */
  name: "WinMega",
  /** The public address (links in metadata, share text): NEXT_PUBLIC_SITE_URL in .env.local */
  url: process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:4200",
  /** Fallback only: the LINE ID staff set in the back office (/settings) is what screens show. */
  lineId: "@pussykh",
} as const;

export function lineShareUrl(text: string) {
  return `https://line.me/R/share?text=${encodeURIComponent(text)}`;
}
