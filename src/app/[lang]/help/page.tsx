import type { Metadata } from "next";
import { HelpCenter } from "@/components/help/help-center";
import { languageAlternates, localizePath } from "@/i18n/config";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { locale, t } = await getI18n();
  return {
    title: t("ศูนย์ช่วยเหลือ"),
    description: t("คำตอบเรื่องสมัคร ฝาก ถอน บัญชี โปรโมชั่น และรางวัล หาได้เองทันที ตลอด 24 ชั่วโมง"),
    alternates: { canonical: localizePath(locale, "/help"), languages: languageAlternates("/help") },
  };
}

/** The help center: answers to what members ask most, written from the site's own settings, and the admin on Telegram. */
export default function HelpPage() {
  return <HelpCenter />;
}
