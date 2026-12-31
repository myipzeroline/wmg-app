/** Raise it whenever public/legacy-colors.js changes, so a phone that kept a copy fetches the new one. */
export const LEGACY_COLORS_VERSION = 1;

/**
 * Runs in <head> after the style sheets, before the first paint. Where the browser cannot draw the theme's colours
 * (oklch() with a decimal lightness or a calc() in it, which iOS 15 Safari cannot read: iPhone 6s, 7 and SE stop
 * there; color-mix(), which came in Safari 16.2) it loads public/legacy-colors.js on the spot, and that rewrites them
 * into colours the browser draws. Every other browser asks three questions of CSS.supports and loads nothing.
 */
export const LEGACY_COLORS_SCRIPT = `try{var C=window.CSS;if(C&&C.supports&&!(C.supports("color","oklch(0.5 0.1 100)")&&C.supports("color","oklch(calc(0.5) 0.1 100)")&&C.supports("color","color-mix(in srgb,red,blue)")))document.write('<script src="/legacy-colors.js?v=${LEGACY_COLORS_VERSION}"><\\/script>')}catch(e){}`;
