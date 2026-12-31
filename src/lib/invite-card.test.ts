import { afterEach, describe, expect, it, vi } from "vitest";
import { words } from "./invite-card";

describe("words (where the invite card may break a line)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("breaks after each space where the browser has no Intl.Segmenter", () => {
    vi.stubGlobal("Intl", Object.assign(Object.create(Intl), { Segmenter: undefined }));
    expect(words("Invite a  friend")).toEqual(["Invite ", "a ", " ", "friend"]);
    expect(words(" lead")).toEqual([" ", "lead"]);
    expect(words("trail ")).toEqual(["trail "]);
    expect(words("ជូនមិត្ត")).toEqual(["ជូនមិត្ត"]);
    expect(words("").join("")).toBe("");
  });

  it("goes by Intl.Segmenter where there is one", () => {
    expect(words("Invite a friend")).toEqual(["Invite", " ", "a", " ", "friend"]);
  });
});
