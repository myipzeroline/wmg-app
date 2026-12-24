import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { getI18n } from "@/i18n/server";
import type { ArtName } from "@/lib/theme-art";
import { ArtImage } from "@/lib/theme-art-context";
import { ContactButton } from "./contact-button";
import { Mascot, type MascotMood } from "./mascot";

type ComingSoonProps = {
  /** Shows the host above the title */
  mascot?: MascotMood;
  /** Cut-out 3D object from the painted art set (in the theme's paint), shown instead of the host */
  art?: ArtName;
  /** Thai source text, translated here */
  title: string;
  /** Thai source text, translated here */
  body: string;
};

export async function ComingSoon({ mascot, art, title, body }: ComingSoonProps) {
  const { t, href } = await getI18n();
  return (
    <section className="flex min-h-[72dvh] flex-col items-center justify-center px-6 py-12 text-center">
      <span className="relative grid size-40 place-items-center rounded-full bg-[radial-gradient(closest-side,oklch(0.38_calc(0.14*var(--accent-c))_calc(var(--accent-h)_+_2)),transparent)]">
        {art ? (
          <ArtImage name={art} sizes="8.5rem" preload className="float-soft h-auto w-34 drop-shadow-[0_0.75rem_1rem_oklch(0.06_0.02_18/0.6)]" />
        ) : mascot ? (
          <Mascot mood={mascot} size={96} preload className="float-soft -mt-4" />
        ) : null}
      </span>
      <h1 className="gold-type mt-6 font-display text-[1.625rem] font-bold">{t(title)}</h1>
      <p className="mt-3 max-w-[32ch] text-mist">{t(body)}</p>
      <div className="mt-8 flex w-full max-w-xs flex-col gap-3">
        <Link href={href("/")} className="btn btn-lg btn-gold">
          {t("กลับหน้าแรก")}
        </Link>
        <ContactButton className="btn btn-lg btn-outline">
          <MessageCircle className="size-5" aria-hidden />
          {t("ทักแอดมินทาง Telegram")}
        </ContactButton>
      </div>
    </section>
  );
}
