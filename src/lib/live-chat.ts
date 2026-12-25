/**
 * The live chat staff set in the back office (Site settings › Live chat): a chat provider's widget, stored as its
 * script's https address and its data-… settings (the back office's domain/live-chat.ts keeps nothing else). Read
 * again here before the tag is built, so a stored value of any other shape puts nothing on the page.
 */

export type LiveChat = { src: string; attrs: Record<string, string> };

const ATTR = /^data-[a-z0-9-]{1,40}$/;
const VALUE = /^[^<>"'`]{0,200}$/;

/** The stored live chat if it is one (an https address, data-… settings of plain text), else null. */
export function liveChatOf(stored: unknown): LiveChat | null {
  if (!stored || typeof stored !== "object") return null;
  const { src, attrs } = stored as { src?: unknown; attrs?: unknown };
  if (typeof src !== "string" || src.length > 500) return null;
  try {
    const url = new URL(src);
    if (url.protocol !== "https:" || url.username || url.password) return null;
  } catch {
    return null;
  }
  const kept: Record<string, string> = {};
  if (attrs && typeof attrs === "object") {
    for (const [name, value] of Object.entries(attrs as Record<string, unknown>).slice(0, 10)) {
      if (!ATTR.test(name) || typeof value !== "string" || !VALUE.test(value)) return null;
      kept[name] = value;
    }
  }
  return { src, attrs: kept };
}
