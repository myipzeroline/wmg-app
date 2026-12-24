import type { MetadataRoute } from "next";
import { imageSrc } from "@/lib/media-ref";
import { SITE } from "@/lib/site";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { getMessages } from "@/i18n/server";
import { translate } from "@/i18n/translate";
import { getSiteInfo } from "@/server/public";
import { getThemeId, THEME_BAR } from "@/server/theme";

/**
 * What phones need to keep the site on the home screen as an app (the install bar asks for it): the name
 * and the icon follow the back office's branding page (the icon staff upload is a 512-pixel square WebP),
 * else the neutral built-in mark (public/brand); the ground follows the theme, as the browser bar does.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const [info, theme, messages] = await Promise.all([getSiteInfo(DEFAULT_LOCALE), getThemeId(), getMessages(DEFAULT_LOCALE)]);
  const brand = info?.brand;
  const name = brand?.name ?? SITE.name;
  const uploaded = imageSrc(brand?.icon, 512);
  const ground = THEME_BAR[theme];
  return {
    id: "/",
    name,
    short_name: name,
    description: brand?.description ?? translate(messages, "ครบทุกสนาม จบในเว็บเดียว สล็อต คาสิโน กีฬา ยิงปลา บัญชีเดียวเล่นได้ทุกค่าย สมัครด้วยเบอร์มือถือ"),
    lang: DEFAULT_LOCALE,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    // The theme's darkest ground, so the app opens without a white flash and in the site's colours.
    background_color: ground,
    theme_color: ground,
    // An uploaded icon is not drawn for a maskable crop: phones show it whole on their own ground.
    icons: uploaded
      ? [{ src: uploaded, sizes: "512x512", purpose: "any" }]
      : [
          { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/brand/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
  };
}
