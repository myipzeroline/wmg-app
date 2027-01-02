import { describe, expect, it } from "vitest";
import { gameLinks } from "./game-links";

const PUSSY = { android: "https://download.pussy888.com/", ios: "https://pussy888.mobi/", web: "https://pussy888.mobi/" };
const KISS = { android: "https://m.thai918kiss.com/", ios: "https://m.thai918kiss.com/", web: "https://918h5game.com/" };

describe("the ways into a game on its sheet", () => {
  it("Pussy888: play on the web first, for every phone, then the Android download; the iPhone link is the web one, so once", () => {
    expect(gameLinks(PUSSY)).toEqual([
      { kind: "web", href: "https://pussy888.mobi/" },
      { kind: "android", href: "https://download.pussy888.com/" },
    ]);
  });

  it("918Kiss: play on the web first, then its one download page for both phones", () => {
    expect(gameLinks(KISS)).toEqual([
      { kind: "web", href: "https://918h5game.com/" },
      { kind: "app", href: "https://m.thai918kiss.com/" },
    ]);
  });

  it("without a web link, as before: the Android download and the iPhone way in", () => {
    expect(gameLinks({ android: "https://a.test/apk", ios: "https://i.test/", web: "" })).toEqual([
      { kind: "android", href: "https://a.test/apk" },
      { kind: "ios", href: "https://i.test/" },
    ]);
  });

  it("a link left empty is no button; nothing set is no buttons", () => {
    expect(gameLinks({ android: "", ios: "https://pussy888.mobi/", web: "https://pussy888.mobi/" })).toEqual([{ kind: "web", href: "https://pussy888.mobi/" }]);
    expect(gameLinks({ android: "https://a.test/apk", ios: "", web: "" })).toEqual([{ kind: "app", href: "https://a.test/apk" }]);
    expect(gameLinks({ android: "", ios: "", web: "" })).toEqual([]);
  });
});
