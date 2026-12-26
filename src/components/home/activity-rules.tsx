"use client";

import { Info, UserPlus } from "lucide-react";
import type { ArtName } from "@/lib/theme-art";
import { ArtImage } from "@/lib/theme-art-context";
import { useId, useState, type ReactNode } from "react";
import { useI18n } from "@/i18n/client";
import { cx, formatMoney } from "@/lib/format";
import { useSiteInfo } from "@/lib/site-info";
import { useAppState } from "@/lib/store";
import { useUI } from "@/lib/ui";
import type { SiteInfo } from "@/server/public";
import { Sheet } from "../sheet";
import { missionTitle } from "@/lib/missions";
import { TierBadge } from "../tier-badge";

/**
 * The rules behind the home sections (daily check-in, daily missions, lucky wheel, VIP levels, referral commission),
 * written out from the numbers staff set in the back office so the text always matches what the site
 * does. Guests read them too, with a sign-up button at the end. Wheel odds are not shown (owner's call).
 */

export type RulesTopic = "checkin" | "missions" | "shop" | "tournament" | "wheel" | "vip" | "referral";

const TITLES: Record<RulesTopic, string> = {
  checkin: "กติกาเช็คอินรายวัน",
  missions: "กติกาภารกิจรายวัน",
  tournament: "กติกาทัวร์นาเมนต์",
  shop: "กติการ้านแลกแต้ม",
  wheel: "กติกากงล้อนำโชค",
  vip: "กติการะดับ VIP",
  referral: "กติกาชวนเพื่อน รับค่าคอม",
};

const ART: Record<RulesTopic, ArtName> = { checkin: "calendar", missions: "chest", shop: "gifts", tournament: "coins", wheel: "wheel", vip: "crown", referral: "megaphone" };

const JOIN: Record<RulesTopic, string> = {
  checkin: "สมัครสมาชิกเพื่อรับแต้มฟรี",
  missions: "สมัครสมาชิกเพื่อเริ่มทำภารกิจ",
  tournament: "สมัครสมาชิกเพื่อร่วมแข่ง",
  shop: "สมัครสมาชิกเพื่อสะสมแต้ม",
  wheel: "สมัครสมาชิกเพื่อหมุนกงล้อ",
  vip: "สมัครเพื่อเริ่มสะสมยอด",
  referral: "สมัครเพื่อรับลิงก์ชวนเพื่อน",
};

/** Satang as baht, whole unless there are satang: 8000 → "฿80", 12550 → "฿125.50" */
const creditsOf = (t: (key: string, vars?: Record<string, string | number>) => string) => (satang: number) =>
  t("{amount} เครดิต", { amount: formatMoney(satang / 100, satang % 100 === 0 ? 0 : 2) });
/** Basis points as a percentage: 80 → "0.8%", 500 → "5%" */
const percent = (bp: number) => `${Math.round(bp) / 100}%`;
const count = (n: number) => n.toLocaleString("en-US");
const strong = (value: ReactNode) => <strong className="font-semibold text-gold-300 tabular-nums">{value}</strong>;
/** A button or tile named in a sentence, kept on one line: “Claim to game” */
const control = (label: string) => <span className="font-semibold whitespace-nowrap text-cream">“{label}”</span>;

/** Worked examples use round amounts a player can picture. */
const EXAMPLE_BETS = 10_000_00;
const EXAMPLE_LOSS = 10_000_00;
const EXAMPLE_FRIENDS = 10;

const wheelOn = (site: SiteInfo) => site.wheel.enabled && site.wheel.prizes.some((amount) => amount > 0);

/** Whether a topic is running: switched-off activities get no rules button. */
function isActive(topic: RulesTopic, site: SiteInfo | null): site is SiteInfo {
  if (!site) return false;
  if (topic === "checkin") return site.checkin.enabled;
  if (topic === "missions") return site.missions.length > 0;
  if (topic === "tournament") return site.tournament !== null;
  if (topic === "shop") return site.shop.enabled && site.shop.items.length > 0;
  if (topic === "wheel") return wheelOn(site);
  if (topic === "vip") return site.levels !== null && site.levels.tiers.length > 0;
  return site.rewards.aff1Bp > 0;
}

/**
 * A section's rules: a small button for its heading and the sheet it opens. Render the sheet in the
 * section, outside the heading, so the dialog inherits nothing from the signboard.
 */
export function useActivityRules(topic: RulesTopic): { button: ReactNode; sheet: ReactNode } {
  const site = useSiteInfo();
  const { t } = useI18n();
  const titleId = useId();
  const [open, setOpen] = useState(false);

  if (!isActive(topic, site)) return { button: null, sheet: null };
  const title = t(TITLES[topic]);
  const close = () => setOpen(false);

  return {
    button: (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={title}
        className="relative inline-flex items-center gap-1 rounded-full border border-gold-700 bg-velvet-950/60 py-0.5 pr-2.5 pl-2 text-[0.8125rem] font-semibold text-gold-200 transition-colors before:absolute before:-inset-x-1.5 before:-inset-y-2.5 before:content-[''] hover:border-gold-500 hover:bg-velvet-900"
      >
        <Info className="size-3.5" aria-hidden />
        {t("กติกา")}
      </button>
    ),
    sheet: (
      <Sheet open={open} onClose={close} titleId={titleId} title={title}>
        <RulesBody topic={topic} site={site} onClose={close} />
      </Sheet>
    ),
  };
}

function RulesBody({ topic, site, onClose }: { topic: RulesTopic; site: SiteInfo; onClose: () => void }) {
  const { member } = useAppState();
  const { openAuth } = useUI();
  const { t } = useI18n();

  return (
    <div className="text-[0.9375rem]">
      {topic === "checkin" ? <CheckinRules site={site} /> : null}
      {topic === "missions" ? <MissionRules site={site} /> : null}
      {topic === "tournament" ? <TournamentRules site={site} /> : null}
      {topic === "shop" ? <ShopRules site={site} /> : null}
      {topic === "wheel" ? <WheelRules site={site} /> : null}
      {topic === "vip" ? <VipRules site={site} /> : null}
      {topic === "referral" ? <ReferralRules site={site} /> : null}

      {member ? (
        <button type="button" onClick={onClose} className="btn btn-outline mt-8 w-full">
          {t("เข้าใจแล้ว")}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            onClose();
            openAuth("register");
          }}
          className="btn btn-lg btn-ruby gloss mt-8 w-full"
        >
          <UserPlus className="size-5" aria-hidden />
          {t(JOIN[topic])}
        </button>
      )}
    </div>
  );
}

/* ---------- building blocks ---------- */

function Lead({ topic, title, children }: { topic: RulesTopic; title: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="gold-type font-display text-[1.5rem] leading-tight font-bold text-balance">{title}</p>
        <p className="mt-1.5 leading-relaxed text-pretty text-mist">{children}</p>
      </div>
      <ArtImage
        name={ART[topic]}
        sizes="6rem"
        className="h-[5.25rem] w-auto shrink-0 drop-shadow-[0_0.5rem_0.625rem_oklch(0.06_0.02_18/0.65)]"
      />
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h3 className="font-display text-[1.0625rem] leading-snug text-cream">{title}</h3>
      {children}
    </section>
  );
}

/** Numbered steps; the list itself carries the order for screen readers. */
function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="mt-3 flex flex-col gap-3">
      {items.filter(Boolean).map((item, i) => (
        <li key={i} className="flex gap-3">
          <span
            className="grid size-7 shrink-0 place-items-center rounded-full border border-gold-600 text-sm font-semibold text-gold-300 tabular-nums"
            aria-hidden
          >
            {i + 1}
          </span>
          <span className="pt-0.5 leading-relaxed text-pretty text-mist">{item}</span>
        </li>
      ))}
    </ol>
  );
}

function Rules({ items }: { items: ReactNode[] }) {
  return (
    <ul className="mt-3 flex flex-col gap-2.5">
      {items.filter(Boolean).map((item, i) => (
        <li key={i} className="flex gap-2.5 leading-relaxed text-mist">
          <span className="mt-[0.7em] size-1.5 shrink-0 rounded-full bg-gold-400" aria-hidden />
          <span className="text-pretty">{item}</span>
        </li>
      ))}
    </ul>
  );
}

function Chips({ items }: { items: string[] }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-1.5">
      {items.map((item, i) => (
        <li key={`${i}-${item}`} className="rounded-full border border-gold-700 px-3 py-1 text-sm text-gold-200 tabular-nums">
          {item}
        </li>
      ))}
    </ul>
  );
}

function Example({ lines }: { lines: ReactNode[] }) {
  const { t } = useI18n();
  const shown = lines.filter(Boolean);
  if (shown.length === 0) return null;
  return (
    <section className="mt-7 rounded-2xl border border-velvet-700 bg-velvet-950 px-4 py-3.5">
      <h3 className="text-sm font-semibold text-gold-300">{t("ตัวอย่าง")}</h3>
      <ul className="mt-1.5 flex flex-col gap-1 leading-relaxed text-mist">
        {shown.map((line, i) => (
          <li key={i} className="text-pretty">
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- the topics ---------- */

/** Every way points come in, as staff have them set: deposits, the daily check-in, daily missions. */
function earnings(site: SiteInfo, t: ReturnType<typeof useI18n>["t"], rich: ReturnType<typeof useI18n>["rich"]): ReactNode[] {
  const baht = creditsOf(t);
  const p = site.points;
  return [
    p.enabled && p.every > 0 && p.points > 0 ? rich("ฝากเงินทุก {amount} ได้ {n} แต้ม (นับจากยอดฝาก ไม่นับโบนัส)", { amount: strong(baht(p.every)), n: strong(count(p.points)) }) : null,
    site.checkin.enabled ? t("เช็คอินรายวัน รับแต้มทุกวัน") : null,
    site.missions.length > 0 ? t("ทำภารกิจรายวัน รับแต้มเพิ่ม") : null,
  ];
}

function ShopRules({ site }: { site: SiteInfo }) {
  const { t, rich } = useI18n();
  const baht = creditsOf(t);
  const shop = site.shop;
  const cheapest = Math.min(...shop.items.map((i) => i.points));
  return (
    <>
      <Lead topic="shop" title={t("แลกแต้มเป็นเครดิต")}>
        {rich("เริ่มแลกได้ตั้งแต่ {n} แต้ม", { n: strong(count(cheapest)) })}
      </Lead>

      <Block title={t("วิธีได้แต้ม")}>
        <Rules items={earnings(site, t, rich)} />
      </Block>

      <Block title={t("วิธีแลก")}>
        <Steps
          items={[
            t("เลือกแพ็กเกจที่แต้มพอ ในร้านแลกแต้ม"),
            rich("กด {button} ระบบหักแต้ม และเติมเครดิตให้ทันที", { button: control(t("แลกเลย")) }),
          ]}
        />
      </Block>

      <Block title={t("แพ็กเกจ")}>
        <Chips items={shop.items.map((i) => t("{n} แต้ม → {amount}", { n: count(i.points), amount: baht(i.credit) }))} />
      </Block>

      <Block title={t("กติกา")}>
        <Rules
          items={[
            shop.perMemberDaily > 0 ? t("แลกได้วันละ {n} ครั้งต่อบัญชี วันใหม่เริ่มเวลาเที่ยงคืน (เวลาไทย)", { n: shop.perMemberDaily }) : null,
            shop.requireDeposit
              ? rich("ต้องมียอดฝากรวมอย่างน้อย {amount} ภายใน {days} วันล่าสุด (นับวันนี้ด้วย)", { amount: strong(baht(shop.minDeposit)), days: shop.withinDays })
              : null,
            shop.turnoverX > 0 ? rich("เครดิตที่แลกได้ต้องทำยอดเล่น {x} เท่าของเครดิตนั้นก่อนถอน", { x: strong(`${shop.turnoverX}`) }) : null,
            t("บางแพ็กเกจมีจำนวนจำกัดต่อวัน ถ้าหมดแล้วแลกใหม่ได้พรุ่งนี้"),
            t("แลกแล้วเปลี่ยนกลับเป็นแต้มไม่ได้"),
          ]}
        />
      </Block>
    </>
  );
}

function TournamentRules({ site }: { site: SiteInfo }) {
  const { t, rich } = useI18n();
  const baht = creditsOf(t);
  const tour = site.tournament!;
  const total = tour.prizes.reduce((sum, p) => sum + p, 0);
  return (
    <>
      <Lead topic="tournament" title={t("แข่งยอดเล่น ชิงรางวัลทุกสัปดาห์")}>
        {rich("รางวัลรวม {amount} แบ่ง {n} อันดับ", { amount: strong(baht(total)), n: tour.prizes.length })}
      </Lead>

      <Block title={t("วิธีร่วมแข่ง")}>
        <Steps
          items={[
            t("เล่นตามปกติ ยอดเล่นนับให้เอง ไม่ต้องสมัครเพิ่ม"),
            tour.minBets > 0 ? rich("มียอดเล่นในสัปดาห์ตั้งแต่ {amount} ขึ้นไป จึงติดอันดับ", { amount: strong(baht(tour.minBets)) }) : null,
            t("ยอดเล่นรวมทั้งสัปดาห์สูงสุด ได้อันดับดีกว่า"),
            t("จบสัปดาห์แล้ว ทีมงานตรวจผลและจ่ายรางวัลเข้ากระเป๋า"),
          ]}
        />
      </Block>

      <Block title={t("รางวัล")}>
        <Chips items={tour.prizes.map((p, i) => t("อันดับ {n}: {amount}", { n: i + 1, amount: baht(p) }))} />
      </Block>

      <Block title={t("กติกา")}>
        <Rules
          items={[
            t("สัปดาห์เริ่มวันจันทร์ 00:00 ถึงวันอาทิตย์ 23:59 (เวลาไทย)"),
            t("ยอดเล่นมาจากรายงานของแต่ละค่าย อัปเดตทุก 10 นาที"),
            t("ยอดเล่นเท่ากัน สมาชิกที่สมัครก่อนได้อันดับดีกว่า"),
            tour.turnoverX > 0 ? rich("เครดิตรางวัลต้องทำเทิร์น {x} เท่าก่อนถอน", { x: strong(`${tour.turnoverX}`) }) : null,
            t("ทีมงานตรวจผลก่อนจ่าย การเล่นที่ผิดเงื่อนไขอาจไม่ได้รับรางวัล"),
          ]}
        />
      </Block>
    </>
  );
}

function MissionRules({ site }: { site: SiteInfo }) {
  const { t, rich } = useI18n();
  const missions = site.missions;
  const total = missions.reduce((sum, m) => sum + m.points, 0);
  const wheel = wheelOn(site);
  const shop = site.shop.enabled && site.shop.items.length > 0;
  return (
    <>
      <Lead topic="missions" title={t("ทำภารกิจ รับแต้มทุกวัน")}>
        {rich("วันนี้มี {n} ภารกิจ รวม {points} แต้ม", { n: missions.length, points: strong(count(total)) })}
      </Lead>

      <Block title={t("วิธีรับแต้ม")}>
        <Steps
          items={[
            t("ทำภารกิจให้ครบตามเป้าภายในวันนั้น"),
            rich("กด {button} ที่ภารกิจนั้น เพื่อรับแต้ม", { button: control(t("รับแต้ม")) }),
            wheel && shop
              ? t("ใช้แต้มหมุนกงล้อนำโชค หรือแลกเป็นเครดิต")
              : wheel
                ? t("ใช้แต้มหมุนกงล้อนำโชค ลุ้นเครดิตฟรี")
                : shop
                  ? t("ใช้แต้มแลกเป็นเครดิต")
                  : null,
          ]}
        />
      </Block>

      <Block title={t("ภารกิจวันนี้")}>
        <Chips items={missions.map((m) => t("{title}: {n} แต้ม", { title: missionTitle(m, t), n: count(m.points) }))} />
      </Block>

      <Block title={t("กติกา")}>
        <Rules
          items={[
            t("ภารกิจเริ่มใหม่ทุกวันเวลาเที่ยงคืน (เวลาไทย) แต้มที่ยังไม่กดรับจะหมดไปพร้อมวันนั้น"),
            t("รับแต้มได้ภารกิจละ 1 ครั้งต่อวัน"),
            missions.some((m) => m.kind === "deposit") ? t("ยอดฝากนับเฉพาะรายการที่อนุมัติแล้วในวันนี้") : null,
            missions.some((m) => m.kind === "play") ? t("ยอดเล่นมาจากรายงานของแต่ละค่าย อัปเดตทุก 10 นาที") : null,
          ]}
        />
      </Block>
    </>
  );
}

function CheckinRules({ site }: { site: SiteInfo }) {
  const { t, rich } = useI18n();
  const baht = creditsOf(t);
  const c = site.checkin;
  const days = c.rewards.length;
  const total = c.rewards.reduce((sum, points) => sum + points, 0);
  const wheel = wheelOn(site);
  const shop = site.shop.enabled && site.shop.items.length > 0;
  const spins = wheel && site.wheel.cost > 0 ? Math.floor(total / site.wheel.cost) : 0;

  // Days in a row that pay the same read as one: "Days 1–6: 1 point a day", "Day 7: 4 points".
  const runs: { from: number; to: number; points: number }[] = [];
  c.rewards.forEach((points, i) => {
    const last = runs.at(-1);
    if (last && last.points === points && last.to === i) last.to = i + 1;
    else runs.push({ from: i + 1, to: i + 1, points });
  });

  return (
    <>
      <Lead topic="checkin" title={t("รับแต้มฟรีทุกวัน")}>
        {rich("เช็คอินครบ {days} วัน รับรวม {n} แต้ม", { days, n: strong(count(total)) })}
      </Lead>

      <Block title={t("วิธีรับแต้ม")}>
        <Steps
          items={[
            rich("กดช่อง {tile} ในเช็คอินรายวัน เพื่อรับแต้ม", { tile: control(t("วันนี้")) }),
            t("กลับมากดรับทุกวันให้ต่อเนื่องครบ {days} วัน", { days }),
            wheel && shop
              ? t("ใช้แต้มหมุนกงล้อนำโชค หรือแลกเป็นเครดิต")
              : wheel
                ? t("ใช้แต้มหมุนกงล้อนำโชค ลุ้นเครดิตฟรี")
                : shop
                  ? t("ใช้แต้มแลกเป็นเครดิต")
                  : null,
          ]}
        />
      </Block>

      <Block title={t("แต้มแต่ละวัน")}>
        <Chips
          items={runs.map((run) =>
            run.from === run.to
              ? t("วันที่ {day}: {n} แต้ม", { day: run.from, n: count(run.points) })
              : t("วันที่ {from}–{to}: {n} แต้ม/วัน", { from: run.from, to: run.to, n: count(run.points) }),
          )}
        />
      </Block>

      <Block title={t("กติกา")}>
        <Rules
          items={[
            t("ต้องเช็คอินต่อเนื่องทุกวัน ถ้าขาด 1 วัน จะกลับไปเริ่มวันที่ 1 ใหม่"),
            t("ครบ {days} วันแล้ว วันถัดไปเริ่มรอบใหม่ที่วันที่ 1", { days }),
            t("กดรับได้วันละ 1 ครั้ง วันใหม่เริ่มเวลาเที่ยงคืน (เวลาไทย)"),
            c.requireDeposit
              ? c.withinDays <= 1
                ? rich("ต้องมียอดฝากวันนี้รวมอย่างน้อย {amount}", { amount: strong(baht(c.minDeposit)) })
                : rich("ต้องมียอดฝากรวมอย่างน้อย {amount} ภายใน {days} วันล่าสุด (นับวันนี้ด้วย)", {
                    amount: strong(baht(c.minDeposit)),
                    days: c.withinDays,
                  })
              : null,
          ]}
        />
      </Block>

      <Example
        lines={[
          spins > 0
            ? rich("เช็คอินครบ {days} วัน ได้ {n} แต้ม หมุนกงล้อได้ {spins} ครั้ง", { days, n: strong(count(total)), spins: strong(count(spins)) })
            : null,
        ]}
      />
    </>
  );
}

function WheelRules({ site }: { site: SiteInfo }) {
  const { t, rich } = useI18n();
  const baht = creditsOf(t);
  const w = site.wheel;
  const p = site.points;
  const pointsOn = p.enabled && p.every > 0 && p.points > 0;
  const checkinOn = site.checkin.enabled;
  const prizes = [...new Set(w.prizes.filter((amount) => amount > 0))].sort((a, b) => a - b);
  const top = prizes.at(-1) ?? 0;
  // The smallest deposit (in whole steps of the points rule) that pays for a spin.
  const depositSteps = pointsOn && w.cost > 0 ? Math.ceil(w.cost / p.points) : 0;
  const earned = depositSteps * p.points;

  return (
    <>
      <Lead topic="wheel" title={t("ลุ้นเครดิตฟรีสูงสุด {amount}", { amount: baht(top) })}>
        {t("ใช้แต้มหมุนกงล้อ ได้เครดิตทันที")}
      </Lead>

      <Block title={t("วิธีเล่น")}>
        <Steps
          items={[
            pointsOn && checkinOn
              ? t("สะสมแต้มจากการฝากเงินและเช็คอินรายวัน")
              : pointsOn
                ? t("สะสมแต้มจากการฝากเงิน")
                : checkinOn
                  ? t("สะสมแต้มจากเช็คอินรายวัน")
                  : null,
            rich("กด {button} ใช้ {n} แต้มต่อครั้ง", { button: control(t("หมุน")), n: strong(count(w.cost)) }),
            t("ได้รางวัลเท่าไหร่ เครดิตเข้าให้ทันที"),
          ]}
        />
      </Block>

      <Block title={t("รางวัลในกงล้อ")}>
        <Chips items={prizes.map(baht)} />
      </Block>

      <Block title={t("กติกา")}>
        <Rules
          items={[
            pointsOn
              ? rich("ฝากเงินทุก {every} รับ {n} แต้ม นับแยกแต่ละครั้งที่ฝาก เศษไม่นับ", { every: strong(baht(p.every)), n: strong(count(p.points)) })
              : null,
            pointsOn ? t("โบนัส คืนยอดเสีย และค่าคอม ไม่ได้แต้ม") : null,
            w.dailyLimit > 0
              ? rich("หมุนได้วันละ {n} ครั้ง วันใหม่เริ่มเวลาเที่ยงคืน (เวลาไทย)", { n: strong(count(w.dailyLimit)) })
              : t("หมุนได้ไม่จำกัดครั้งต่อวัน ขอแค่แต้มพอ"),
            w.turnoverX > 0
              ? rich("เครดิตที่ได้ต้องทำยอดเล่น {x} เท่าก่อนถอน", { x: strong(w.turnoverX) })
              : t("เครดิตที่ได้ไม่ต้องทำยอดเล่น"),
          ]}
        />
      </Block>

      <Example
        lines={[
          depositSteps > 0
            ? rich("ฝาก {amount} ได้ {n} แต้ม หมุนกงล้อได้ {spins} ครั้ง", {
                amount: strong(baht(depositSteps * p.every)),
                n: strong(count(earned)),
                spins: strong(count(Math.floor(earned / w.cost))),
              })
            : null,
          w.turnoverX > 0
            ? rich("ได้เครดิต {won} ต้องมียอดเล่นครบ {need} ก่อนถอน", { won: strong(baht(top)), need: strong(baht(top * w.turnoverX)) })
            : null,
        ]}
      />
    </>
  );
}

function VipRules({ site }: { site: SiteInfo }) {
  const { member } = useAppState();
  const { t, rich } = useI18n();
  const baht = creditsOf(t);
  const levels = site.levels;
  if (!levels) return null;
  const tiers = levels.tiers;
  const current = member && member.level !== null ? Math.min(member.level, tiers.length - 1) : null;
  const maxCashback = Math.max(...tiers.map((tier) => tier.cashbackBp));
  const maxBonus = Math.max(...tiers.map((tier) => tier.bonus));

  // Cashback example: the member's own level (or the first) against the best rate.
  const base = tiers[current ?? 0];
  const best = tiers.reduce((top, tier) => (tier.cashbackBp >= top.cashbackBp ? tier : top), tiers[0]);
  const cashbackLine = (tier: (typeof tiers)[number]) =>
    rich("ระดับ {tier} คืน {pct} ได้คืน {amount}", {
      tier: tier.name,
      pct: percent(tier.cashbackBp),
      amount: strong(baht(Math.round((EXAMPLE_LOSS * tier.cashbackBp) / 10_000))),
    });

  return (
    <>
      <Lead topic="vip" title={t("ยิ่งเล่น ยิ่งได้มาก")}>
        {maxCashback > 0 && maxBonus > 0
          ? rich("คืนยอดเสียสูงสุด {pct} ทุกสัปดาห์ และโบนัสเลื่อนระดับสูงสุด {amount}", { pct: strong(percent(maxCashback)), amount: strong(baht(maxBonus)) })
          : maxCashback > 0
            ? rich("คืนยอดเสียสูงสุด {pct} ทุกสัปดาห์", { pct: strong(percent(maxCashback)) })
            : maxBonus > 0
              ? rich("โบนัสเลื่อนระดับสูงสุด {amount}", { amount: strong(baht(maxBonus)) })
              : t("ระดับยิ่งสูง สิทธิ์ยิ่งมาก")}
      </Lead>

      <Block title={t("วิธีเลื่อนระดับ")}>
        <Steps
          items={[
            t("เล่นบนเว็บ ยอดเล่นทุกเครดิตนับสะสมให้อัตโนมัติ"),
            t("ยอดเล่นสะสมถึงเกณฑ์ ระบบเลื่อนระดับให้เอง ไม่ต้องกดรับ"),
            maxBonus > 0 ? t("รับโบนัสเลื่อนระดับ พร้อมสิทธิ์ของระดับใหม่") : t("ได้สิทธิ์ของระดับใหม่"),
          ]}
        />
      </Block>

      <Block title={t("สิทธิ์แต่ละระดับ")}>
        <ol className="mt-3 overflow-hidden rounded-2xl border border-velvet-700">
          {tiers.map((tier, i) => {
            const mine = i === current;
            const facts: [label: string, value: string][] = [];
            if (tier.cashbackBp > 0) facts.push([t("คืนยอดเสีย"), percent(tier.cashbackBp)]);
            facts.push([t("ถอนสูงสุด/วัน"), tier.withdrawDaily > 0 ? baht(tier.withdrawDaily) : t("ไม่จำกัด")]);
            if (tier.bonus > 0) facts.push([t("โบนัสเลื่อนระดับ"), baht(tier.bonus)]);
            return (
              <li
                key={i}
                aria-current={mine ? "true" : undefined}
                className={cx("flex items-center gap-3 px-3.5 py-3", i > 0 && "border-t border-velvet-700", mine && "bg-velvet-850")}
              >
                <TierBadge level={i} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-semibold text-cream">{tier.name}</span>
                    {mine ? <span className="rounded-full bg-gold-400 px-2 text-[0.6875rem] font-semibold text-gold-ink">{t("ระดับของคุณ")}</span> : null}
                  </p>
                  <p className="text-sm text-dust">
                    {i === 0 ? t("เริ่มต้นทันทีที่สมัคร") : t("ยอดเล่นสะสม {amount} ขึ้นไป", { amount: baht(tier.minBets) })}
                  </p>
                  {/* Each perk stays whole; a row wraps between perks, never inside one */}
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-sm leading-relaxed text-mist">
                    {facts.map(([label, value]) => (
                      <span key={label} className="whitespace-nowrap">
                        {label} <span className="font-semibold text-cream tabular-nums">{value}</span>
                      </span>
                    ))}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </Block>

      <Block title={t("กติกา")}>
        <Rules
          items={[
            t("ยอดเล่นสะสมนับจากทุกค่ายบนเว็บตั้งแต่วันที่สมัคร อัปเดตทุก 10 นาที"),
            t("ระดับไม่มีลด ถึงจะเล่นน้อยลงก็ยังอยู่ระดับเดิม"),
            maxBonus > 0
              ? levels.turnoverX > 0
                ? rich("โบนัสเลื่อนระดับจ่ายครั้งเดียวต่อระดับ เครดิตเข้าให้อัตโนมัติ และต้องทำยอดเล่น {x} เท่าก่อนถอน", { x: strong(levels.turnoverX) })
                : t("โบนัสเลื่อนระดับจ่ายครั้งเดียวต่อระดับ เครดิตเข้าให้อัตโนมัติ")
              : null,
            maxCashback > 0 ? t("คืนยอดเสียทุกสัปดาห์ นับวันจันทร์ถึงวันอาทิตย์ สัปดาห์ไหนเล่นเสีย รับคืนตาม % ของระดับคุณ") : null,
            maxCashback > 0 ? rich("ยอดคืนเข้ากระเป๋าคืนยอดเสียหลังจบสัปดาห์ กด {button} ที่หน้าฝาก-ถอน", { button: control(t("รับเป็นเครดิต")) }) : null,
            maxCashback > 0 && site.rewards.cashbackCapX > 0 ? rich("ยอดคืนที่กดรับแล้ว ถอนได้สูงสุด {x} เท่าของยอดที่รับ", { x: strong(site.rewards.cashbackCapX) }) : null,
          ]}
        />
      </Block>

      <Example
        lines={
          maxCashback > 0
            ? [
                rich("สัปดาห์นี้เล่นเสีย {loss}", { loss: strong(baht(EXAMPLE_LOSS)) }),
                base.cashbackBp > 0 ? cashbackLine(base) : null,
                best !== base ? cashbackLine(best) : null,
              ]
            : []
        }
      />
    </>
  );
}

function ReferralRules({ site }: { site: SiteInfo }) {
  const { member } = useAppState();
  const { t, rich } = useI18n();
  const baht = creditsOf(t);
  const { aff1Bp, aff2Bp } = site.rewards;
  const share = (bets: number, bp: number) => baht(Math.round((bets * bp) / 10_000));

  return (
    <>
      <Lead topic="referral" title={t("{rate}% ทุกยอดเล่น", { rate: Math.round(aff1Bp) / 100 })}>
        {t("เพื่อนเล่นได้หรือเสีย คุณก็ได้ค่าคอม ชวนได้ไม่จำกัด")}
      </Lead>

      <Block title={t("วิธีรับค่าคอม")}>
        <Steps
          items={[
            t("คัดลอกลิงก์ชวนเพื่อน หรือแชร์ทาง Telegram"),
            member
              ? rich("เพื่อนสมัครผ่านลิงก์ หรือกรอกรหัสผู้แนะนำ {code} ตอนสมัคร", { code: strong(member.refCode) })
              : t("เพื่อนสมัครผ่านลิงก์ หรือกรอกรหัสผู้แนะนำของคุณตอนสมัคร"),
            t("ทุกวันที่เพื่อนเล่น คุณได้ค่าคอม"),
          ]}
        />
      </Block>

      <Block title={t("กติกา")}>
        <Rules
          items={[
            rich("ได้ {pct} จากทุกยอดเล่นของเพื่อนที่คุณชวน", { pct: strong(percent(aff1Bp)) }),
            aff2Bp > 0 ? rich("ได้เพิ่ม {pct} จากยอดเล่นของเพื่อนที่เพื่อนคุณชวนมาอีกทอด", { pct: strong(percent(aff2Bp)) }) : null,
            t("ค่าคอมของแต่ละวัน เข้ากระเป๋าค่าแนะนำในวันถัดไป"),
            rich("กด {button} ที่หน้าฝาก-ถอน เพื่อรับค่าคอมเป็นเครดิต ขั้นต่ำ 1 เครดิต", { button: control(t("รับเป็นเครดิต")) }),
            site.rewards.affiliateCapX > 0 ? rich("ค่าคอมที่กดรับแล้ว ถอนได้สูงสุด {x} เท่าของยอดที่รับ", { x: strong(site.rewards.affiliateCapX) }) : null,
            t("เพื่อนกดลิงก์แล้วสมัครภายใน 30 วัน ก็ยังนับเป็นเพื่อนที่คุณชวน"),
          ]}
        />
      </Block>

      <Example
        lines={[
          rich("เพื่อนเล่น {bets} คุณได้ค่าคอม {amount}", { bets: strong(baht(EXAMPLE_BETS)), amount: strong(share(EXAMPLE_BETS, aff1Bp)) }),
          aff2Bp > 0
            ? rich("เพื่อนของเพื่อนเล่น {bets} คุณได้อีก {amount}", { bets: strong(baht(EXAMPLE_BETS)), amount: strong(share(EXAMPLE_BETS, aff2Bp)) })
            : null,
          rich("ชวนเพื่อน {n} คน เล่นคนละ {bets} คุณได้ {amount}", {
            n: strong(EXAMPLE_FRIENDS),
            bets: strong(baht(EXAMPLE_BETS)),
            amount: strong(share(EXAMPLE_BETS * EXAMPLE_FRIENDS, aff1Bp)),
          }),
        ]}
      />
    </>
  );
}
