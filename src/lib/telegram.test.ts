import { describe, expect, it } from "vitest";
import { telegramChatUrl, telegramHandle } from "./telegram";

describe("the admin's Telegram as staff set it", () => {
  it("becomes a chat link from a name, with or without its @", () => {
    expect(telegramChatUrl("@winmega999")).toBe("https://t.me/winmega999");
    expect(telegramChatUrl("winmega999")).toBe("https://t.me/winmega999");
  });

  it("keeps a t.me link as it is, spaces around it trimmed", () => {
    expect(telegramChatUrl(" https://t.me/+AbCdEf ")).toBe("https://t.me/+AbCdEf");
  });

  it("gives no link while none is set or the name cannot be one", () => {
    expect(telegramChatUrl("")).toBeNull();
    expect(telegramChatUrl("bad name!")).toBeNull();
    expect(telegramChatUrl("@abc")).toBeNull();
  });

  it("reads as @name on screen, and as nothing for an invite link", () => {
    expect(telegramHandle("winmega999")).toBe("@winmega999");
    expect(telegramHandle("https://t.me/+AbCdEf")).toBe("");
  });
});
