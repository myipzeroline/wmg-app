import { telegramChatUrl } from "@/lib/telegram";

/** The notice's words (Thai source text), each with its Khmer and English in i18n/messages. */
const WORDS = {
  title: "เบราว์เซอร์ในเครื่องนี้เก่าเกินไป",
  lead: "เว็บเปิดในเครื่องนี้ไม่ได้ อัปเดตตามนี้แล้วเปิดใหม่อีกครั้ง",
  ios: "ไปที่ ตั้งค่า > ทั่วไป > รายการอัปเดตซอฟต์แวร์ อัปเดต iOS เป็น 15.4 ขึ้นไป แล้วเปิดเว็บด้วย Safari",
  iosStuck: "iPhone 6, 6 Plus, 5s และรุ่นที่เก่ากว่าอัปเดตได้ถึง iOS 12 เท่านั้น ใช้เครื่องอื่นหรือทักแอดมิน",
  android: "อัปเดต Google Chrome จาก Play Store หรือติดตั้ง Firefox แล้วเปิดเว็บด้วยแอปนั้น",
  device: "เครื่องนี้:",
  contact: "ทักแอดมินทาง Telegram",
} as const;

export const OLD_BROWSER_WORDS: readonly string[] = Object.values(WORDS);

/**
 * Shown instead of the page on a browser too old to run it (lib/old-browser: the head style keeps it hidden, the
 * style the head script adds shows it, hides the rest and writes the phone into the device line, "iOS 12.5"). Drawn
 * by the server in the page's language; plain markup nothing changes, so React hydrates it as drawn.
 */
export function OldBrowserNotice({ t, telegram }: { t: (key: string) => string; telegram: string }) {
  const chat = telegramChatUrl(telegram);
  return (
    <div id="old-browser">
      <div className="ob-box">
        <h1>{t(WORDS.title)}</h1>
        <p>{t(WORDS.lead)}</p>
        <div className="ob-ios">
          <h2>iPhone</h2>
          <p>{t(WORDS.ios)}</p>
          <p className="ob-note">{t(WORDS.iosStuck)}</p>
        </div>
        <div className="ob-android">
          <h2>Android</h2>
          <p>{t(WORDS.android)}</p>
        </div>
        <p className="ob-device">
          {t(WORDS.device)} <span id="old-browser-device" />
        </p>
        {chat ? (
          <a href={chat} className="ob-button">
            {t(WORDS.contact)}
          </a>
        ) : null}
      </div>
    </div>
  );
}
