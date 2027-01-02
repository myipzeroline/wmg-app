import { describe, expect, it } from "vitest";
import { readTransferGames } from "./transfer-games";

describe("Pussy888 and 918Kiss as staff set them up", () => {
  it("are played on the web from any phone by default: Pussy888 at pussy888.mobi, 918Kiss at 918h5game.com", () => {
    expect(readTransferGames(undefined).pussy888.web).toBe("https://pussy888.mobi/");
    expect(readTransferGames(undefined).kiss918.web).toBe("https://918h5game.com/");
  });

  it("keep a setting saved before the web link existed, with the default web link", () => {
    const kiss = readTransferGames({ kiss918: { shown: true, android: "https://a.test/x", ios: "https://a.test/x", lowCredit: 500_00 } }).kiss918;
    expect(kiss).toMatchObject({ android: "https://a.test/x", ios: "https://a.test/x", web: "https://918h5game.com/" });
  });

  it("take a web link staff typed as an https address, and drop one that is not", () => {
    expect(readTransferGames({ kiss918: { web: "918h5game.com" } }).kiss918.web).toBe("https://918h5game.com/");
    expect(readTransferGames({ kiss918: { web: "javascript:x" } }).kiss918.web).toBe("");
    expect(readTransferGames({ kiss918: { web: "" } }).kiss918.web).toBe("");
  });
});
