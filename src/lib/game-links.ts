import type { TransferLinks } from "./transfer-games";

/**
 * A way into Pussy888 or 918Kiss on its sheet: "web" plays in the phone's browser (every phone), "app" is one
 * download page for both phones, "android" an Android-only download, "ios" the iPhone's own way in.
 */
export type GameLink = { kind: "web" | "app" | "android" | "ios"; href: string };

/**
 * The buttons a game's sheet offers, in order: playing on the web first, then the download; the iPhone link gets a
 * button of its own only when it is neither the web version nor the Android page. Links left empty give none.
 */
export function gameLinks({ android, ios, web }: TransferLinks): GameLink[] {
  const links: GameLink[] = [];
  if (web) links.push({ kind: "web", href: web });
  if (android) links.push({ kind: ios && ios !== android ? "android" : "app", href: android });
  if (ios && ios !== android && ios !== web) links.push({ kind: "ios", href: ios });
  return links;
}
