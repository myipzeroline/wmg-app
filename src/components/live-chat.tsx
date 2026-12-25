import Script from "next/script";
import type { LiveChat } from "@/lib/live-chat";

/**
 * The chat provider's widget staff set in the back office, on every page. Loaded while the browser is idle, after
 * everything else (Next's lazyOnload, meant for chat plugins), so it never slows the site down.
 */
export function LiveChatScript({ chat }: { chat: LiveChat | null | undefined }) {
  if (!chat) return null;
  return <Script id="live-chat" src={chat.src} strategy="lazyOnload" {...chat.attrs} />;
}
