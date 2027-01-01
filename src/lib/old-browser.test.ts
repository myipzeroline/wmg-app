import { parse } from "acorn";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { OLD_BROWSER_SCRIPT, OLD_BROWSER_STYLE } from "./old-browser";

const IPHONE_6_IOS_12 = "Mozilla/5.0 (iPhone; CPU iPhone OS 12_5_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1";
const ANDROID_6_CHROME_90 = "Mozilla/5.0 (Linux; Android 6.0; SM-J700F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/90.0.4430.91 Mobile Safari/537.36";
const SAMSUNG_INTERNET_12 = "Mozilla/5.0 (Linux; Android 9; SM-A105F) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/12.1 Chrome/79.0.3945.136 Mobile Safari/537.36";
const IPHONE_17 = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const OLD_WINDOWS_CHROME = "Mozilla/5.0 (Windows NT 6.1; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/88.0.4324.150 Safari/537.36";

type El = { tag: string; text: string; attached: boolean; sheet?: unknown; appendChild: (node: { data: string }) => void };

/**
 * A page being parsed, as far as the head script can see it: `layerInterface` is window.CSSLayerBlockRule,
 * `keepsLayer` whether the CSS parser keeps an @layer block (a browser without layers drops it). What the script
 * leaves in <head> is what it added and did not take away again.
 */
function page({ ua, layerInterface, keepsLayer }: { ua: string; layerInterface: boolean; keepsLayer: boolean }) {
  const made: El[] = [];
  const document = {
    head: {
      appendChild: (el: El) => {
        el.attached = true;
        el.sheet = { cssRules: keepsLayer && /^@layer /.test(el.text) ? [{}] : [] };
        return el;
      },
      removeChild: (el: El) => ((el.attached = false), el),
    },
    createElement: (tag: string) => {
      const el: El = { tag, text: "", attached: false, appendChild: (node) => void (el.text += node.data) };
      made.push(el);
      return el;
    },
    createTextNode: (data: string) => ({ data }),
  };
  const window: Record<string, unknown> = { document, navigator: { userAgent: ua } };
  if (layerInterface) window.CSSLayerBlockRule = function CSSLayerBlockRule() {};
  runInNewContext(OLD_BROWSER_SCRIPT, { window, document, navigator: window.navigator });
  const left = made.filter((el) => el.attached);
  return { made, left, css: left.map((el) => el.text).join("") };
}

describe("the old-browser check in <head>", () => {
  it("is plain ES5, so the oldest phones can run it", () => {
    expect(() => parse(OLD_BROWSER_SCRIPT, { ecmaVersion: 5 })).not.toThrow();
  });

  it("leaves a current browser alone: it has cascade layers, so nothing is probed or added", () => {
    const p = page({ ua: IPHONE_17, layerInterface: true, keepsLayer: true });
    expect(p.made).toEqual([]);
  });

  it("never marks a browser whose CSS keeps @layer, even without the layer interface", () => {
    expect(page({ ua: IPHONE_17, layerInterface: false, keepsLayer: true }).left).toEqual([]);
  });

  it("on an iPhone stuck on iOS 12, adds one style: only the notice, its iPhone part, and the phone's iOS", () => {
    const p = page({ ua: IPHONE_6_IOS_12, layerInterface: false, keepsLayer: false });
    expect(p.left).toHaveLength(1);
    expect(p.left[0].tag).toBe("style");
    expect(p.css).toContain("body>*{display:none!important}");
    expect(p.css).toContain("body>#old-browser{display:block!important}");
    expect(p.css).toContain("#old-browser .ob-android{display:none}");
    expect(p.css).not.toContain(".ob-ios{display:none}");
    expect(p.css).toContain('#old-browser-device::after{content:"iOS 12.5"}');
    expect(p.css).toContain("#old-browser .ob-device{display:block}");
  });

  it("on an old Android, names its browser: Chrome, or Samsung Internet before the Chrome it is built on", () => {
    const chrome = page({ ua: ANDROID_6_CHROME_90, layerInterface: false, keepsLayer: false });
    expect(chrome.css).toContain("#old-browser .ob-ios{display:none}");
    expect(chrome.css).toContain('content:"Android 6.0 · Chrome 90"');
    expect(page({ ua: SAMSUNG_INTERNET_12, layerInterface: false, keepsLayer: false }).css).toContain('content:"Android 9 · Samsung Internet 12"');
  });

  it("shows a computer both ways to update and no phone line", () => {
    const p = page({ ua: OLD_WINDOWS_CHROME, layerInterface: false, keepsLayer: false });
    expect(p.css).toContain("body>#old-browser{display:block!important}");
    expect(p.css).not.toMatch(/\.ob-(ios|android)\{display:none\}/);
    expect(p.css).not.toContain("content:");
    expect(p.css).not.toContain(".ob-device{display:block}");
  });
});

describe("the notice's style", () => {
  it("is plain CSS an old browser reads: no @layer, oklch(), color-mix() or var()", () => {
    expect(OLD_BROWSER_STYLE).not.toBe("");
    expect(OLD_BROWSER_STYLE).not.toMatch(/@layer|oklch\(|color-mix\(|var\(/);
  });
});
