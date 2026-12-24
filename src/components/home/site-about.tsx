import { ChevronDown } from "lucide-react";
import { CREDITS_PER_DOLLAR } from "@/lib/credits";
import { getI18n } from "@/i18n/server";
import { aboutBlocks, foldAt, type AboutBlock } from "@/lib/about-text";
import type { HomeAbout } from "@/server/public";

/**
 * What the site is, in words, at the foot of the home page: for the visitor who scrolls that far, and for
 * search engines. Staff write it on the back office's branding page; until they do, the site says it itself.
 * The opening paragraph shows; the rest folds under “read more”, still in the page.
 */
export async function SiteAbout({
  about,
  brand,
}: {
  about: HomeAbout;
  brand: string;
}) {
  const { t } = await getI18n();
  const title =
    about.title ?? t("{brand} ครบทุกสนาม จบในเว็บเดียว", { brand });
  const blocks: AboutBlock[] = about.text
    ? aboutBlocks(about.text)
    : [
        {
          kind: "paragraph",
          lines: [
            t(
              "{brand} รวมสล็อต คาสิโน กีฬา การ์ด โป๊กเกอร์ และยิงปลาจากหลายสิบค่ายไว้ในที่เดียว สมัครครั้งเดียวด้วยเบอร์มือถือ แล้วเข้าเล่นได้ทุกค่ายบนเว็บทันที ไม่ต้องโหลดแอป ไม่ต้องจำยูสแยกแต่ละค่าย เล่นได้ทั้งบน Android และ iPhone",
              { brand },
            ),
          ],
        },
        { kind: "heading", text: t("บัญชีเดียว เล่นได้ทุกค่าย") },
        {
          kind: "paragraph",
          lines: [
            t(
              "ฝากครั้งเดียว เครดิตเข้าอัตโนมัติ $1 = {rate} เครดิต สลับจากกีฬาไปสล็อตหรือคาสิโนได้ทันทีโดยไม่ต้องโยกเงิน ถอนเข้าบัญชีที่ผูกไว้ และดูสถานะทุกรายการได้จากหน้ากระเป๋าเงิน",
              { rate: CREDITS_PER_DOLLAR },
            ),
          ],
        },
        { kind: "heading", text: t("รางวัลและกิจกรรมทุกวัน") },
        {
          kind: "paragraph",
          lines: [
            t(
              "เช็คอินรับแต้มฟรีทุกวัน หมุนกงล้อลุ้นเครดิต ทำภารกิจสะสมแต้มแล้วแลกเป็นเครดิต เลื่อนระดับ VIP รับโบนัส และชวนเพื่อนรับค่าคอมทุกวัน ทุกกิจกรรมมีกติกาเขียนไว้ชัดเจน",
            ),
          ],
        },
        { kind: "heading", text: t("เล่นอย่างมีสติ") },
        {
          kind: "paragraph",
          lines: [
            t(
              "สำหรับผู้มีอายุ 18 ปีขึ้นไปเท่านั้น ตั้งงบการเล่นของตัวเองและหยุดพักเมื่อรู้สึกว่าเล่นมากเกินไป มีคำถามดูได้ที่ศูนย์ช่วยเหลือหรือทักแอดมิน",
            ),
          ],
        },
      ];
  if (blocks.length === 0) return null;
  const fold = foldAt(blocks);
  const lead = blocks.slice(0, fold);
  const rest = blocks.slice(fold);

  return (
    <section id="about" aria-labelledby="about-title" className="px-4 pt-12">
      <div className="panel px-5 py-5">
        <h2
          id="about-title"
          className="font-display text-lg leading-snug text-balance text-cream"
        >
          {title}
        </h2>
        <div className="mt-2">{lead.map(block)}</div>
        {rest.length > 0 ? (
          <details className="group mt-3">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-semibold text-gold-300 hover:text-gold-200 [&::-webkit-details-marker]:hidden">
              <span className="group-open:hidden">{t("อ่านเพิ่มเติม")}</span>
              <span className="hidden group-open:inline">{t("ย่อข้อความ")}</span>
              <ChevronDown
                className="size-4 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                aria-hidden
              />
            </summary>
            <div>{rest.map(block)}</div>
          </details>
        ) : null}
      </div>
    </section>
  );
}

function block(b: AboutBlock, i: number) {
  if (b.kind === "heading")
    return (
      <h3
        key={i}
        className="mt-5 font-display text-base leading-snug text-gold-200 first:mt-0"
      >
        {b.text}
      </h3>
    );
  if (b.kind === "list")
    return (
      <ul
        key={i}
        className="mt-2 list-disc pl-5 text-sm leading-relaxed text-mist marker:text-gold-500"
      >
        {b.items.map((item, j) => (
          <li key={j}>{item}</li>
        ))}
      </ul>
    );
  return (
    <p key={i} className="mt-2 text-sm leading-relaxed text-mist">
      {b.lines.map((line, j) => (
        <span key={j}>
          {j > 0 ? <br /> : null}
          {line}
        </span>
      ))}
    </p>
  );
}
