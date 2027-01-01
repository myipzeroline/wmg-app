/**
 * The admin's Telegram as staff set it in the back office (site.telegram). A plain module: the server layout (the
 * old-browser notice) and the screens (through lib/site-info) both read it.
 */

/** Telegram usernames: a letter, then letters, digits or underscores, 5 to 32 in all. */
const TELEGRAM_NAME = /^[A-Za-z][A-Za-z0-9_]{4,31}$/;

/** The chat link for the admin's Telegram as staff set it ("@name", or a t.me link); null while none is set. */
export function telegramChatUrl(contact: string): string | null {
  const c = contact.trim();
  if (/^https:\/\/t\.me\/\S+$/i.test(c)) return c;
  const name = c.replace(/^@/, "");
  return TELEGRAM_NAME.test(name) ? `https://t.me/${name}` : null;
}

/** How the admin's Telegram reads on screen: "@name"; empty for an invite link or while none is set. */
export function telegramHandle(contact: string): string {
  const name = contact.trim().replace(/^@/, "");
  return TELEGRAM_NAME.test(name) ? `@${name}` : "";
}
