import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import en from "@/i18n/messages/en";
import km from "@/i18n/messages/km";
import { OLD_BROWSER_WORDS, OldBrowserNotice } from "./old-browser-notice";

const t = (key: string) => key;
const draw = (telegram: string) => renderToStaticMarkup(createElement(OldBrowserNotice, { t, telegram }));

describe("the notice for phones too old to run the site", () => {
  it("is in every page as plain markup the head script never changes (its style hides and shows it)", () => {
    const html = draw("@winmega999");
    expect(html).toMatch(/^<div id="old-browser"><div class="ob-box">/);
    expect(html).toContain('<span id="old-browser-device"></span>');
  });

  it("tells an iPhone and an Android what to update", () => {
    const html = draw("@winmega999");
    expect(html).toContain('class="ob-ios"');
    expect(html).toContain("อัปเดต iOS เป็น 15.4 ขึ้นไป");
    expect(html).toContain("iPhone 6, 6 Plus, 5s");
    expect(html).toContain('class="ob-android"');
    expect(html).toContain("ติดตั้ง Firefox");
  });

  it("links the admin's Telegram as staff set it, and shows no button while none is set", () => {
    expect(draw("@winmega999")).toContain('<a href="https://t.me/winmega999" class="ob-button">ทักแอดมินทาง Telegram</a>');
    expect(draw("")).not.toContain("<a");
  });

  it("has every one of its words in Khmer and English", () => {
    expect(OLD_BROWSER_WORDS.length).toBeGreaterThan(0);
    expect(OLD_BROWSER_WORDS.filter((w) => !km[w] || !en[w])).toEqual([]);
  });
});
