import { SITE } from "@/lib/site";
import { DEFAULT_LOCALE, isLocale, localizePath } from "@/i18n/config";

/**
 * Where a game's own exit button leads (the callback address the game is opened with). Games play in a
 * tab of their own, so this closes it; where the browser will not close it, or the game took the site's
 * own page, it goes to the home page in the member's language instead.
 */
export function GET(request: Request) {
  const lang = new URL(request.url).searchParams.get("lang");
  const home = localizePath(isLocale(lang) ? lang : DEFAULT_LOCALE, "/");
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${SITE.name}</title></head>
<body style="background:#100b20">
<script>(function(){var home=${JSON.stringify(home)};window.close();setTimeout(function(){location.replace(home)},300);})();</script>
<noscript><a href="${home}">${SITE.name}</a></noscript>
</body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
