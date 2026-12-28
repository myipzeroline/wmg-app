import { ArrowDownToLine } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ComingSoon } from "@/components/coming-soon";
import { Picture } from "@/components/picture";
import { languageAlternates, localizePath } from "@/i18n/config";
import { getI18n } from "@/i18n/server";
import { formatCredits } from "@/lib/credits";
import { exampleDeposit } from "@/lib/promo-example";
import { depositMost, exactDeposit } from "@/lib/promo-offer";
import { clockText } from "@/lib/promo-rules";
import { getPromotions, type Promotion } from "@/server/public";
import { ArtImage } from "@/lib/theme-art-context";

export async function generateMetadata(): Promise<Metadata> {
  const { locale, t } = await getI18n();
  return {
    title: t("โปรโมชั่น"),
    alternates: { canonical: localizePath(locale, "/promotions"), languages: languageAlternates("/promotions") },
  };
}

// Credits with the decimals they have (300.5 credits is not 301).
const baht = (satang: number) => formatCredits(satang);

/** The promotions staff switched on in the back office (/promotions there), each with its deposit button. */
export default async function PromotionsPage() {
  const { locale, t, href } = await getI18n();
  const promotions = await getPromotions(locale);

  if (promotions.length === 0) {
    return <ComingSoon art="gifts" title="ยังไม่มีโปรโมชั่นในตอนนี้" body="ติดตามโปรใหม่ได้ที่หน้านี้และแบนเนอร์หน้าแรก หรือทักแอดมินเพื่อสอบถามได้ตลอด 24 ชั่วโมง" />;
  }

  const terms = (p: Promotion) =>
    [
      p.awayDays > 0 ? t("สำหรับสมาชิกที่ไม่ได้ฝากมา {n} วันขึ้นไป", { n: p.awayDays }) : null,
      // Happy hour, birthday and streak promotions (lib/promo-rules)
      p.hours ? t("เฉพาะเวลา {from}–{to} น. (Happy hour)", { from: clockText(p.hours.from), to: clockText(p.hours.to) }) : null,
      p.birthday === "day" ? t("โปรวันเกิด: รับได้ในวันเกิด ปีละครั้ง") : null,
      p.birthday === "week" ? t("โปรวันเกิด: รับได้ในสัปดาห์เกิด (7 วันนับจากวันเกิด) ปีละครั้ง") : null,
      p.birthday === "month" ? t("โปรวันเกิด: รับได้ตลอดเดือนเกิด ปีละครั้ง") : null,
      p.birthday ? t("กรอกวันเกิดที่หน้ากระเป๋าเงิน แท็บบัญชี ไว้ล่วงหน้าอย่างน้อย 30 วัน") : null,
      p.streakDays > 0 ? t("ฝากทุกวันติดต่อกัน {n} วัน รับโบนัสในวันที่ {n}", { n: p.streakDays }) : null,
      p.bonusPercent > 0 ? t("โบนัส {pct}%", { pct: p.bonusPercent }) : null,
      p.bonusPercent > 0 && p.maxBonus > 0 ? t("สูงสุด {amount} เครดิต", { amount: baht(p.maxBonus) }) : null,
      // The one amount it takes (its minimum and most deposit the same), else its minimum.
      exactDeposit(p) !== null
        ? t("ฝาก {amount} เครดิตพอดีเท่านั้น", { amount: baht(p.minDeposit) })
        : p.minDeposit > 0
          ? t("ฝากขั้นต่ำ {amount} เครดิต", { amount: baht(p.minDeposit) })
          : null,
      p.bonusPercent > 0 && p.turnoverX > 0 ? t("เทิร์น {x} เท่าของยอดฝาก+โบนัส", { x: p.turnoverX }) : null,
      p.bonusPercent > 0 && p.withdrawCapX > 0 ? t("ถอนได้สูงสุด {x} เท่าของยอดฝาก", { x: p.withdrawCapX }) : null,
      p.bonusPercent > 0 && p.withdrawCapMax > 0 ? t("ถอนได้สูงสุด {amount} เครดิต", { amount: baht(p.withdrawCapMax) }) : null,
      // A deposit above its most deposit, or its fixed most (whose cap would cut the member's own money), takes no
      // promotion (lib/promo-offer depositMost).
      p.bonusPercent > 0 && depositMost(p) > 0 && exactDeposit(p) === null ? t("ฝากได้ไม่เกิน {amount} เครดิต", { amount: baht(depositMost(p)) }) : null,
      p.firstDepositOnly ? t("เฉพาะยอดฝากแรกของบัญชี") : null,
      p.oncePerUser ? t("รับได้ครั้งเดียวต่อบัญชี") : null,
    ].filter((x): x is string => x !== null);

  return (
    <div className="px-4 pt-6 pb-8">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="gold-type font-display text-[1.75rem] font-bold">{t("โปรโมชั่น")}</h1>
          <p className="mt-1 text-sm text-mist">{t("เลือกโปรตอนสร้างรายการฝาก โบนัสเข้าพร้อมยอดฝากเมื่ออนุมัติ")}</p>
        </div>
        <ArtImage name="gifts" sizes="5rem" preload className="h-auto w-20 shrink-0" />
      </div>

      <ul className="mt-5 flex flex-col gap-4">
        {promotions.map((p) => (
          <li key={p.id} className="overflow-hidden rounded-3xl border border-velvet-700 bg-velvet-900 p-4">
            {p.image ? (
              <Picture
                src={p.image}
                cdnWidth={900}
                alt=""
                width={1200}
                height={600}
                sizes="(min-width: 30rem) 28rem, 92vw"
                className="-mx-4 -mt-4 mb-4 aspect-[2/1] w-[calc(100%+2rem)] max-w-none object-cover"
              />
            ) : null}
            <h2 className="font-display text-xl font-semibold text-cream">{p.title}</h2>
            {p.summary ? <p className="mt-1 text-mist">{p.summary}</p> : null}
            {terms(p).length > 0 ? (
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {terms(p).map((term) => (
                  <li key={term} className="rounded-full border border-gold-700 px-2.5 py-1 text-xs text-gold-200">
                    {term}
                  </li>
                ))}
              </ul>
            ) : null}
            {p.bonusPercent > 0 && (p.turnoverX > 0 || p.withdrawCapX > 0 || p.withdrawCapMax > 0) ? <Example p={p} t={t} /> : null}
            {p.details ? (
              <details className="mt-3 rounded-2xl bg-velvet-950 px-3 py-2 text-sm text-mist">
                <summary className="min-h-9 cursor-pointer py-1 font-medium text-cream">{t("เงื่อนไขโปรโมชั่น")}</summary>
                <p className="mt-1 pb-1 leading-relaxed whitespace-pre-line">{p.details}</p>
              </details>
            ) : null}
            <Link href={href(p.bonusPercent > 0 ? `/wallet?promo=${p.id}#deposit` : "/wallet#deposit")} className="btn btn-gold mt-4 min-h-11 w-full">
              <ArrowDownToLine className="size-5" aria-hidden />
              {p.bonusPercent > 0 ? t("ฝากเงินรับโปรนี้") : t("ฝากเงิน")}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * What the promotion gives on a deposit it is made for (lib/promo-example: a round one, or with a fixed withdrawal most
 * the one that reaches its most bonus) and the play it asks before withdrawing, worked out the way the back office pays
 * it: bonus = deposit × % (up to the cap), play needed = (deposit + bonus) × turnover, and the most that can be
 * withdrawn = deposit × the withdrawal cap, its fixed most, or the tighter of the two.
 */
function Example({ p, t }: { p: Promotion; t: (key: string, vars?: Record<string, string | number>) => string }) {
  const deposit = exampleDeposit(p);
  const raw = Math.floor((deposit * p.bonusPercent) / 100);
  const bonus = p.maxBonus > 0 ? Math.min(raw, p.maxBonus) : raw;
  const play = (deposit + bonus) * p.turnoverX;
  // The withdrawal cap as the back office keeps it: the deposit times the multiple, the fixed most, the tighter of the two.
  const caps = [p.withdrawCapX > 0 ? deposit * p.withdrawCapX : 0, p.withdrawCapMax].filter((c) => c > 0);
  const cap = caps.length > 0 ? Math.min(...caps) : null;
  return (
    <p className="mt-3 rounded-2xl border border-velvet-700 bg-velvet-950 px-3 py-2.5 text-sm leading-relaxed text-mist text-pretty">
      <span className="font-semibold text-gold-300">{t("ตัวอย่าง")}</span>{" "}
      {p.turnoverX > 0
        ? t("ฝาก {deposit} เครดิต ได้โบนัส {bonus} เครดิต ต้องมียอดเล่นรวม {play} เครดิต ก่อนถอน (ยอดฝาก+โบนัส × {x})", {
            deposit: baht(deposit),
            bonus: baht(bonus),
            play: baht(play),
            x: p.turnoverX,
          })
        : t("ฝาก {deposit} เครดิต ได้โบนัส {bonus} เครดิต", { deposit: baht(deposit), bonus: baht(bonus) })}
      {cap !== null
        ? ` ${
            cap === deposit * p.withdrawCapX
              ? t("ถอนได้สูงสุด {max} เครดิต (ยอดฝาก × {x})", { max: baht(cap), x: p.withdrawCapX })
              : t("ถอนได้สูงสุด {max} เครดิต", { max: baht(cap) })
          }`
        : null}
    </p>
  );
}
