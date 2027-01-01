/**
 * Phones too old to run the site. Tailwind 4 keeps every style inside @layer, which Safari before 15.4 (iPhone 6 and
 * 5s stop at iOS 12), Chrome before 99, Firefox before 97, Samsung Internet before 18 and old UC Browser drop whole:
 * the page comes unstyled and its scripts mostly fail, silently. On those browsers the page shows only the notice
 * (components/old-browser-notice): what to update and the admin's Telegram.
 */

/**
 * First in <head>, plain ES5 so the oldest phones run it. A browser is too old when it has no layer interface AND
 * its CSS parser drops a probe @layer block (so a browser with layers is never marked, whatever it exposes). Then it
 * adds one <style> to <head>: the rest of <body> hidden, the notice shown with only the iPhone or the Android part
 * when the phone is known, and the phone itself ("iOS 12.5", "Android 6.0 · Chrome 90") as generated text.
 *
 * Only a style, nothing React drew is touched: where React still runs (iOS 15.0–15.3), a page React renders again
 * after a hydration mismatch loses <html>'s attributes and <body>'s children, but its <style>s stay.
 */
export const OLD_BROWSER_SCRIPT = String.raw`(function () {
  try {
    if ("CSSLayerBlockRule" in window) return;
    var d = document, probe = d.createElement("style");
    probe.appendChild(d.createTextNode("@layer old-browser-probe{html{color:inherit}}"));
    d.head.appendChild(probe);
    var kept = probe.sheet && probe.sheet.cssRules && probe.sheet.cssRules.length;
    d.head.removeChild(probe);
    if (kept) return;
    var ua = navigator.userAgent || "", ios = /iPhone|iPad|iPod/.test(ua), android = /Android/.test(ua);
    var css = "body>*{display:none!important}body>#old-browser{display:block!important}";
    if (ios) css += "#old-browser .ob-android{display:none}";
    else if (android) css += "#old-browser .ob-ios{display:none}";
    var device = "", m;
    if (ios && (m = /OS (\d+)[_.](\d+)/.exec(ua))) device = "iOS " + m[1] + "." + m[2];
    else if (android && (m = /Android (\d+(?:\.\d+)?)/.exec(ua))) {
      device = "Android " + m[1];
      var names = [["SamsungBrowser", "Samsung Internet"], ["UCBrowser", "UC Browser"], ["Firefox", "Firefox"], ["Chrome", "Chrome"]];
      for (var i = 0; i < names.length; i++) {
        var b = new RegExp(names[i][0] + "/(\\d+)").exec(ua);
        if (b) {
          device += " · " + names[i][1] + " " + b[1];
          break;
        }
      }
    }
    if (device) css += '#old-browser .ob-device{display:block}#old-browser-device::after{content:"' + device + '"}';
    var on = d.createElement("style");
    on.appendChild(d.createTextNode(css));
    d.head.appendChild(on);
  } catch (e) {}
})();`;

/**
 * The notice's look, plain CSS an old browser reads (no @layer, oklch(), color-mix(), var(), flex gap or dvh):
 * hidden until the head script shows it, then drawn in the theme's darkest velvet with the admin's Telegram button.
 */
export const OLD_BROWSER_STYLE = [
  '#old-browser{display:none;min-height:100vh;margin:0;padding:48px 24px;box-sizing:border-box;background:#100b20;color:#f4ecd8;font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Noto Sans Khmer","Khmer Sangam MN",sans-serif}',
  "#old-browser .ob-box{max-width:420px;margin:0 auto}",
  "#old-browser h1{margin:0 0 12px;font-size:22px;line-height:1.35;color:#fff}",
  "#old-browser h2{margin:24px 0 6px;font-size:17px;color:#f2c14e}",
  "#old-browser p{margin:0 0 10px}",
  "#old-browser .ob-note{font-size:14px;color:#b8aecb}",
  "#old-browser .ob-device{display:none;margin-top:20px;font-size:14px;color:#b8aecb}",
  "#old-browser .ob-button{display:block;margin-top:24px;padding:14px 16px;border-radius:12px;background:#2aabee;color:#fff;font-weight:bold;text-align:center;text-decoration:none}",
].join("");
