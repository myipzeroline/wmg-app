"use client";

import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Gamepad2, Gift, History, KeyRound, Send, Sparkles, UserPlus, type LucideIcon } from "lucide-react";
import { CREDITS_PER_DOLLAR, WITHDRAW_STEP, formatCredits, formatDollars, withdrawableUnits, withdrawLeast } from "@/lib/credits";
import type { ReactNode } from "react";
import type { GameIconName } from "@/components/game-icon";
import { useI18n } from "@/i18n/client";
import type { Vars } from "@/i18n/translate";
import { formatMoney } from "@/lib/format";
import { telegramChatUrl, useSiteInfo } from "@/lib/site-info";
import { useAppState } from "@/lib/store";
import { MIN_MOVE_BAHT, TRANSFER_GAME_IDS, TRANSFER_GAME_NAME } from "@/lib/transfer-games";
import { useUI } from "@/lib/ui";
import { walletHref } from "@/lib/wallet-tabs";

/*
 * The help center's questions and answers, written from the numbers staff set in the back office and from
 * the member's own state, so an answer never says something the site does not do. A question that does
 * not apply (a switched-off activity, no QR payments) is left out.
 */

export type HelpCategory = "start" | "deposit" | "withdraw" | "account" | "rewards";

export const HELP_CATEGORIES: readonly { id: HelpCategory; label: string; icon: GameIconName }[] = [
  { id: "start", label: "เริ่มต้นใช้งาน", icon: "slot-machine" },
  { id: "deposit", label: "ฝากเงิน", icon: "wallet" },
  { id: "withdraw", label: "ถอนเงิน", icon: "money-bag" },
  { id: "account", label: "บัญชีและรหัสผ่าน", icon: "crown" },
  { id: "rewards", label: "โปรและรางวัล", icon: "gift" },
];

export type HelpAction = { label: string; Icon: LucideIcon; tone?: "telegram" } & ({ href: string; external?: boolean } | { onClick: () => void });

/** One part of an answer: a paragraph, numbered steps, a worked example, or a line about the member themself. */
export type HelpBlock =
  | { kind: "p"; node: ReactNode }
  | { kind: "steps"; items: ReactNode[] }
  | { kind: "list"; items: ReactNode[] }
  | { kind: "example"; node: ReactNode }
  | { kind: "you"; node: ReactNode; tone: "gold" | "jade" };

export interface HelpItem {
  id: string;
  category: HelpCategory;
  question: string;
  blocks: HelpBlock[];
  /** the answer as plain text, for the search box */
  text: string;
  actions: HelpAction[];
}

/** Satang as baht, whole unless there are satang: 50000 → "฿500" */
const creditsOf = (t: (key: string, vars?: Record<string, string | number>) => string) => (satang: number) =>
  t("{amount} เครดิต", { amount: formatMoney(satang / 100, satang % 100 === 0 ? 0 : 2) });
/** A balance a withdrawal leaves a remainder of: 71 steps and 3 tenths of one (71.3 credits at $1 = 10 credits). */
const WITHDRAW_EXAMPLE = WITHDRAW_STEP * 71 + (WITHDRAW_STEP * 3) / 10;
/** Basis points as a percentage: 80 → "0.8", 500 → "5" */
const pct = (bp: number) => String(Math.round(bp) / 100);
const gold = (value: ReactNode) => <strong className="font-semibold whitespace-nowrap text-gold-300 tabular-nums">{value}</strong>;

export function useHelpItems(): HelpItem[] {
  const site = useSiteInfo();
  const { member } = useAppState();
  const { t, rich, href } = useI18n();
  const baht = creditsOf(t);
  const { openAuth, openTransfer } = useUI();
  const chat = telegramChatUrl(site?.telegram ?? "");
  // Pussy888 and 918Kiss, when staff show them: played in their own apps, with money moved in.
  const appGames = TRANSFER_GAME_IDS.filter((id) => site?.transferGames[id]?.live);
  const appNames = appGames.map((id) => TRANSFER_GAME_NAME[id]).join(" / ");
  const countedNames = appGames.filter((id) => site?.transferGames[id]?.counted).map((id) => TRANSFER_GAME_NAME[id]).join(" / ");

  /** A sentence with its numbers in gold, and the same sentence as text for the search. */
  const texts: string[] = [];
  const say = (key: string, vars: Vars = {}): ReactNode => {
    texts.push(t(key, vars));
    return Object.keys(vars).length ? rich(key, Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, gold(v)]))) : t(key);
  };
  const item = (id: string, category: HelpCategory, question: string, build: () => { blocks: HelpBlock[]; actions?: HelpAction[] }): HelpItem => {
    texts.length = 0;
    const { blocks, actions = [] } = build();
    return { id, category, question: t(question), blocks, text: texts.join(" "), actions };
  };

  // The admin on Telegram, once staff have set where.
  const contact: HelpAction[] = chat ? [{ label: t("แชทกับแอดมินทาง Telegram"), Icon: Send, href: chat, external: true, tone: "telegram" }] : [];
  const wallet = site?.wallet;
  const hasQr = (site?.gateways.length ?? 0) > 0;
  const items: HelpItem[] = [];

  /* ---------- getting started ---------- */

  items.push(
    item("signup", "start", "สมัครสมาชิกต้องใช้อะไรบ้าง", () => ({
      blocks: [
        { kind: "p", node: say("ใช้แค่เบอร์มือถือ 10 หลัก (ขึ้นต้นด้วย 06, 08 หรือ 09) และรหัสผ่าน {n} ตัวขึ้นไป สมัครฟรี ใช้เวลาไม่ถึงนาที", { n: 8 }) },
        { kind: "p", node: say("ต้องมีอายุ 18 ปีขึ้นไป ถ้าเพื่อนให้รหัสผู้แนะนำมา กรอกตอนสมัครได้เลย") },
      ],
      actions: !member && site?.registrationOpen !== false ? [{ label: t("สมัครฟรี"), Icon: UserPlus, onClick: () => openAuth("register") }] : [],
    })),
    item("play", "start", "เข้าเล่นได้ที่ไหน", () => ({
      blocks: [
        { kind: "p", node: say("ทุกค่ายเล่นบนเว็บนี้ได้เลย ไม่ต้องดาวน์โหลดแอปหรือจำรหัสแยก สล็อต คาสิโน กีฬา การ์ด โป๊กเกอร์ และยิงปลา รวมอยู่ในส่วน “รวมทุกค่าย” บนหน้าแรก") },
        {
          kind: "steps",
          items: [
            say("เลือกหมวดด้านบน หรือพิมพ์ชื่อค่ายหรือเกมส์ในช่องค้นหา"),
            say("กดค่ายที่ชอบ ถ้าค่ายมีหลายเกมส์ให้เลือกเกมส์ก่อน ระบบพาเข้าเล่นทันที"),
            say("เครดิตบนเว็บใช้เล่นได้ทันที 1 เครดิตบนเว็บ = 1 เครดิตในเกม กดปุ่มกลับในหน้าเล่นเพื่อกลับมาที่เว็บ"),
          ],
        },
        ...(appGames.length > 0 ? [{ kind: "p" as const, node: say("ยกเว้น {games} ที่เล่นผ่านแอปของเกมส์เอง กดการ์ดเกมส์บนหน้าแรกเพื่อเปิดบัญชีและโยกเงิน", { games: appNames }) }] : []),
      ],
      actions: [
        { label: t("ไปที่รวมทุกค่าย"), Icon: Gamepad2, href: href("/#games") },
      ],
    })),
    ...(appGames.length > 0
      ? [
          item("app-games", "start", "เล่น Pussy888 / 918Kiss ยังไง", () => ({
            blocks: [
              { kind: "p", node: say("{games} เล่นผ่านแอปของเกมส์ มีเครดิตแยกจากกระเป๋าหลักของเว็บ จึงต้องโยกเงินเข้าก่อนเล่น", { games: appNames }) },
              {
                kind: "steps",
                items: [
                  say("กดการ์ดเกมส์บนหน้าแรก แล้วกด “เปิดบัญชี” ได้ยูสเซอร์และรหัสผ่านสำหรับเข้าแอปทันที"),
                  say("ดาวน์โหลดแอปจากปุ่มในหน้าต่างเดียวกัน แล้วเข้าสู่ระบบในแอปด้วยยูสเซอร์และรหัสผ่านนั้น"),
                  say("โยกเงินจากกระเป๋าหลักเข้าเกมส์ ครั้งละ {min} เครดิต ขึ้นไป เครดิตเข้าแอปทันที", { min: MIN_MOVE_BAHT }),
                  say("จะถอนเงิน ออกจากเกมส์ในแอปก่อน แล้วโยกเครดิตกลับมาที่กระเป๋าหลัก จากนั้นถอนได้ตามปกติ"),
                ],
              },
              ...(countedNames ? [{ kind: "p" as const, node: say("ยอดเล่นใน {games} นับเป็นเทิร์นโบนัส ยอดสะสม VIP และคืนยอดเสียเหมือนค่ายอื่น", { games: countedNames }) }] : []),
            ],
            actions: appGames.map((id) => ({ label: TRANSFER_GAME_NAME[id], Icon: ArrowLeftRight, onClick: () => openTransfer(id) })),
          })),
        ]
      : []),
    item("one-device", "start", "เข้าเว็บพร้อมกันหลายเครื่องได้ไหม", () => ({
      blocks: [
        {
          kind: "p",
          node: say("บัญชีหนึ่งเข้าได้ทีละเครื่อง เมื่อเข้าจากเครื่องใหม่ เครื่องเดิมจะออกจากระบบเอง ถ้าคุณไม่ได้เข้าเอง ให้เข้าสู่ระบบแล้วเปลี่ยนรหัสผ่านเว็บทันที"),
        },
      ],
      actions: member ? [{ label: t("เปลี่ยนรหัสผ่านเว็บ"), Icon: KeyRound, href: href("/wallet#account") }] : [],
    })),
  );

  /* ---------- deposits ---------- */

  items.push(
    item("deposit-how", "deposit", "ฝากเงินยังไง", () => ({
      blocks: [
        { kind: "p", node: say("ฝากครั้งแรก ผูกบัญชีธนาคารของคุณก่อน ตั้งได้ครั้งเดียว และชื่อบัญชีต้องตรงกับชื่อของคุณ") },
        {
          kind: "steps",
          items: [
            ...(hasQr ? [say("“ฝากผ่าน KHQR”: ใส่ยอดเป็นดอลลาร์ แล้วสแกนจ่ายจากแอปธนาคารใดก็ได้ เครดิตเข้าเองอัตโนมัติ $1 = {rate} เครดิต", { rate: CREDITS_PER_DOLLAR })] : []),
            wallet?.depositWindowMin
              ? say("“โอนผ่านธนาคาร”: ระบบแสดงบัญชีและยอดที่ต้องโอน โอนให้ตรงทุกสตางค์จากบัญชีที่ผูกไว้ ภายใน {n} นาที", { n: wallet.depositWindowMin })
              : say("“โอนผ่านธนาคาร”: ระบบแสดงบัญชีและยอดที่ต้องโอน โอนให้ตรงทุกสตางค์จากบัญชีที่ผูกไว้"),
          ],
        },
        ...(wallet ? [{ kind: "p" as const, node: say("ฝากได้ครั้งละ {min} ถึง {max} ถ้าเลือกโปรโมชั่นไว้ โบนัสเข้าพร้อมยอดฝาก", { min: baht(wallet.depositMin), max: baht(wallet.depositMax) }) }] : []),
      ],
      actions: member ? [{ label: t("ไปฝากเงิน"), Icon: ArrowDownToLine, href: href("/wallet#deposit") }] : [],
    })),
    item("deposit-missing", "deposit", "โอนแล้วแต่เครดิตไม่เข้า", () => ({
      blocks: [
        { kind: "p", node: say("ตรวจ 3 อย่างนี้ก่อน") },
        { kind: "steps", items: [say("โอนจากบัญชีที่ผูกไว้กับเว็บ"), say("ยอดตรงกับที่หน้าชำระเงินแสดงทุกสตางค์"), say("โอนภายในเวลาที่หน้าชำระเงินกำหนด")] },
        { kind: "p", node: say("ถ้ารายการหมดเวลาแต่คุณโอนไปแล้วไม่เกิน {n} นาที ระบบยังเติมเครดิตให้เอง ถ้าครบทุกข้อแล้วยังไม่เข้า ส่งสลิปให้แอดมินทาง Telegram", { n: 30 }) },
      ],
      actions: [...contact, ...(member ? [{ label: t("ดูประวัติการฝาก"), Icon: History, href: href(walletHref("history", "deposit")) }] : [])],
    })),
    item("deposit-account", "deposit", "โอนจากบัญชีของคนอื่นได้ไหม", () => ({
      blocks: [
        { kind: "p", node: say("ไม่ได้ ต้องโอนจากบัญชีที่ผูกไว้เท่านั้น ระบบจับคู่เงินเข้ากับบัญชีของคุณ เงินที่โอนจากบัญชีอื่นจะไม่เข้าเครดิตเอง") },
        { kind: "p", node: say("ถ้าเผลอโอนจากบัญชีอื่น ติดต่อแอดมินพร้อมสลิปทันที") },
      ],
      actions: contact,
    })),
  );

  /* ---------- withdrawals ---------- */

  items.push(
    item("withdraw-how", "withdraw", "ถอนเงินยังไง ได้เงินเมื่อไร", () => ({
      blocks: [
        { kind: "p", node: say("กด “ถอนทั้งหมด” ที่หน้าฝาก-ถอน ระบบถอนเครดิตทั้งหมดในกระเป๋าหลัก เงินโอนเข้าบัญชีที่ผูกไว้เท่านั้น และแจ้งให้ทราบทันทีเมื่อโอนแล้ว ถ้ามีเครดิตใน Pussy888 หรือ 918Kiss โยกกลับกระเป๋าหลักก่อน") },
        // Withdrawals go out in whole $0.10 steps (lib/credits WITHDRAW_STEP): 71.3 credits withdraw 71 ($7.10).
        {
          kind: "p",
          node: say("ยอดถอนนับทีละ {usd} ({step} เครดิต) เศษที่ไม่ถึงจะอยู่ในกระเป๋าต่อ เช่น มี {have} ถอนได้ {take} ({takeUsd})", {
            usd: formatDollars(WITHDRAW_STEP),
            step: formatCredits(WITHDRAW_STEP),
            have: t("{n} เครดิต", { n: formatCredits(WITHDRAW_EXAMPLE) }),
            take: t("{n} เครดิต", { n: formatCredits(withdrawableUnits(WITHDRAW_EXAMPLE)) }),
            takeUsd: formatDollars(withdrawableUnits(WITHDRAW_EXAMPLE)),
          }),
        },
        ...(wallet
          ? [
              {
                kind: "p" as const,
                node: say("ขั้นต่ำ {min} ({minUsd}) สูงสุดครั้งละ {max} ({maxUsd}) ยอดที่เกินถอนได้ครั้งถัดไป วันละ {n} ครั้ง", {
                  min: baht(withdrawLeast(wallet.withdrawMin)),
                  max: baht(wallet.withdrawMax),
                  minUsd: formatDollars(withdrawLeast(wallet.withdrawMin)),
                  maxUsd: formatDollars(wallet.withdrawMax),
                  n: wallet.withdrawPerDay,
                }),
              },
            ]
          : []),
      ],
      actions: member ? [{ label: t("ไปถอนเงิน"), Icon: ArrowUpFromLine, href: href("/wallet#withdraw") }] : [],
    })),
    item("turnover", "withdraw", "ทำไมถอนไม่ได้ ระบบบอกให้ทำยอดเล่นก่อน", () => ({
      blocks: [
        { kind: "p", node: say("เมื่อรับโบนัสหรือรางวัล ต้องมียอดเล่นครบตามเงื่อนไข (เรียกว่า “เทิร์น”) ก่อนถอน ยอดเล่นอัปเดตจากรายงานของแต่ละค่ายทุก {n} นาที", { n: 10 }) },
        {
          kind: "example",
          node: say("ฝาก {deposit} รับโบนัส {bonus} โปรเทิร์น {x} เท่า ต้องมียอดเล่น (1,000 + 500) × 3 = {total} ก่อนถอน", { deposit: baht(100_000), bonus: baht(50_000), x: 3, total: baht(450_000) }),
        },
        ...(member
          ? member.turnoverRequired > 0
            ? [{ kind: "you" as const, tone: "gold" as const, node: say("ตอนนี้คุณต้องทำยอดเล่นอีก {amount} ก่อนถอน", { amount: baht(member.turnoverRequired) }) }]
            : [{ kind: "you" as const, tone: "jade" as const, node: say("ตอนนี้คุณไม่มียอดเล่นค้าง ถอนได้เลย") }]
          : []),
      ],
      actions: [{ label: t("ดูเงื่อนไขโปรโมชั่น"), Icon: Gift, href: href("/promotions") }],
    })),
    item("withdraw-account", "withdraw", "ถอนเข้าบัญชีอื่นได้ไหม", () => ({
      blocks: [{ kind: "p", node: say("ไม่ได้ เงินถอนโอนเข้าบัญชีที่ผูกไว้เท่านั้น เพื่อความปลอดภัยของเงินคุณ ถ้าต้องการเปลี่ยนบัญชี ติดต่อแอดมินเพื่อยืนยันตัวตนก่อน") }],
      actions: contact,
    })),
  );

  /* ---------- account and passwords ---------- */

  items.push(
    item("forgot", "account", "ลืมรหัสผ่านเข้าเว็บ", () => ({
      blocks: [{ kind: "p", node: say("ทักแอดมินทาง Telegram แจ้งเบอร์ที่สมัคร แอดมินจะยืนยันตัวตนแล้วตั้งรหัสผ่านใหม่ให้ เข้าได้แล้วเปลี่ยนเป็นรหัสของคุณเองที่ “เปลี่ยนรหัสผ่านเว็บ”") }],
      actions: contact,
    })),
    item("game-login", "account", "ต้องมียูสหรือรหัสแยกแต่ละค่ายไหม", () => ({
      blocks: [
        { kind: "p", node: say("ไม่ต้อง เข้าสู่ระบบเว็บด้วยเบอร์มือถือแล้วกดเข้าเล่นได้ทุกค่าย ระบบจัดการบัญชีเล่นให้เองทั้งหมด") },
        ...(appGames.length > 0
          ? [{ kind: "p" as const, node: say("ยกเว้น {games} ที่เข้าแอปด้วยยูสเซอร์และรหัสผ่านที่ได้ตอนเปิดบัญชีในเว็บนี้ ดูรหัสหรือตั้งรหัสใหม่ได้ทุกเมื่อในหน้าต่างของเกมส์", { games: appNames }) }]
          : []),
      ],
      actions: member ? [] : [{ label: t("เข้าสู่ระบบ"), Icon: KeyRound, onClick: () => openAuth("login") }],
    })),
    item("bank-change", "account", "ผูกบัญชีธนาคารผิด หรืออยากเปลี่ยนบัญชี", () => ({
      blocks: [{ kind: "p", node: say("บัญชีธนาคารตั้งได้ครั้งเดียว และชื่อบัญชีต้องตรงกับชื่อของคุณ ถ้าต้องการแก้ไขหรือเปลี่ยน ติดต่อแอดมินเพื่อยืนยันตัวตน") }],
      actions: contact,
    })),
    item("history", "account", "ดูประวัติฝาก ถอน โยกเงิน และรางวัลได้ที่ไหน", () => ({
      blocks: [
        {
          kind: "steps",
          items: [
            say("เปิดหน้าฝาก-ถอน แล้วกดแท็บ “ประวัติ” หรือกดรูปโปรไฟล์ด้านบน แล้วเลือกประวัติที่ต้องการ"),
            say("เลือกประวัติ: ฝากเงิน ถอนเงิน โยกเงินเกมส์ หรือโปรและกิจกรรม"),
            say("ค้นหาด้วยเลขที่รายการหรือจำนวนเงิน กรองตามสถานะหรือช่วงเวลา และเปลี่ยนหน้าได้ที่ท้ายรายการ"),
            say("กดที่รายการเพื่อดูรายละเอียด และคัดลอกเลขที่รายการส่งให้แอดมินเมื่อต้องการให้ช่วยตรวจ"),
          ],
        },
      ],
      actions: member
        ? [
            { label: t("ดูประวัติการฝาก"), Icon: ArrowDownToLine, href: href(walletHref("history", "deposit")) },
            { label: t("ดูประวัติการถอน"), Icon: ArrowUpFromLine, href: href(walletHref("history", "withdraw")) },
          ]
        : [{ label: t("เข้าสู่ระบบ"), Icon: KeyRound, onClick: () => openAuth("login") }],
    })),
  );

  /* ---------- promotions and rewards ---------- */

  items.push(
    item("promotion", "rewards", "รับโปรโมชั่นยังไง", () => ({
      blocks: [{ kind: "p", node: say("เลือกโปรที่หัวข้อ “รับโปรโมชั่น” ตอนสร้างรายการฝาก โบนัสเข้าพร้อมยอดฝากเมื่อเครดิตเข้า แต่ละโปรมีเงื่อนไขและเทิร์นต่างกัน ดูได้ที่หน้าโปรโมชั่น") }],
      actions: [{ label: t("ดูโปรโมชั่น"), Icon: Gift, href: href("/promotions") }],
    })),
  );

  if (site) {
    const wheelOn = site.wheel.enabled && site.wheel.prizes.some((p) => p > 0);
    const shopOn = site.shop.enabled && site.shop.items.length > 0;
    const earns = site.points.enabled || site.checkin.enabled || site.missions.length > 0;
    if (earns && (wheelOn || shopOn)) {
      items.push(
        item("points", "rewards", "แต้มได้จากอะไร ใช้ทำอะไรได้บ้าง", () => ({
          blocks: [
            { kind: "p", node: say("ได้แต้มจาก") },
            {
              kind: "list",
              items: [
                site.points.enabled ? say("ฝากทุก {amount} ได้ {n} แต้ม", { amount: baht(site.points.every), n: site.points.points }) : null,
                site.checkin.enabled ? say("เช็คอินรายวัน") : null,
                site.missions.length > 0 ? say("ทำภารกิจรายวัน") : null,
              ].filter((x) => x !== null),
            },
            { kind: "p", node: say("ใช้แต้ม") },
            {
              kind: "list",
              items: [wheelOn ? say("หมุนกงล้อนำโชค ครั้งละ {n} แต้ม", { n: site.wheel.cost }) : null, shopOn ? say("แลกเป็นเครดิตที่ร้านแลกแต้ม") : null].filter(
                (x) => x !== null,
              ),
            },
          ],
          actions: [{ label: t("ไปเล่นกิจกรรม"), Icon: Sparkles, href: href(wheelOn ? "/#wheel" : "/#shop") }],
        })),
      );
    }

    const rewardTurnovers = [
      wheelOn && site.wheel.turnoverX > 0 ? (["รางวัลกงล้อนำโชค {x} เท่า", site.wheel.turnoverX] as const) : null,
      shopOn && site.shop.turnoverX > 0 ? (["เครดิตจากร้านแลกแต้ม {x} เท่า", site.shop.turnoverX] as const) : null,
      site.levels && site.levels.turnoverX > 0 ? (["โบนัสเลื่อนระดับ VIP {x} เท่า", site.levels.turnoverX] as const) : null,
      site.tournament && site.tournament.turnoverX > 0 ? (["รางวัลทัวร์นาเมนต์ {x} เท่า", site.tournament.turnoverX] as const) : null,
    ].filter((x) => x !== null);
    if (rewardTurnovers.length > 0) {
      items.push(
        item("reward-turnover", "rewards", "รางวัลจากกิจกรรมต้องทำเทิร์นไหม", () => ({
          blocks: [
            { kind: "p", node: say("เครดิตรางวัลต้องมียอดเล่นตามจำนวนเท่านี้ก่อนถอน") },
            { kind: "list", items: rewardTurnovers.map(([key, x]) => say(key, { x })) },
          ],
        })),
      );
    }

    const cashbacks = site.levels?.tiers.map((tier) => tier.cashbackBp).filter((bp) => bp > 0) ?? [];
    const cashback = cashbacks.length > 0 ? Math.max(...cashbacks) : site.rewards.cashbackBp;
    if (cashback > 0) {
      items.push(
        item("cashback", "rewards", "คืนยอดเสียได้ยังไง", () => ({
          blocks: [
            {
              kind: "p",
              node:
                cashbacks.length > 0
                  ? say("ทุกสัปดาห์ (จันทร์ถึงอาทิตย์) คืนยอดเสียสุทธิตามระดับ VIP สูงสุด {pct}% กด “รับเป็นเครดิต” ได้ที่หน้าฝาก-ถอน", { pct: pct(cashback) })
                  : say("ทุกสัปดาห์ (จันทร์ถึงอาทิตย์) คืนยอดเสียสุทธิ {pct}% กด “รับเป็นเครดิต” ได้ที่หน้าฝาก-ถอน", { pct: pct(cashback) }),
            },
            ...(site.rewards.cashbackCapX > 0 ? [{ kind: "p" as const, node: say("ยอดคืนที่กดรับแล้ว ถอนได้สูงสุด {x} เท่าของยอดที่รับ", { x: site.rewards.cashbackCapX }) }] : []),
          ],
          actions: member ? [{ label: t("ไปที่รางวัลของฉัน"), Icon: Gift, href: href("/wallet#rewards") }] : [],
        })),
      );
    }

    if (site.rewards.aff1Bp > 0) {
      items.push(
        item("referral", "rewards", "ชวนเพื่อนได้อะไร", () => ({
          blocks: [
            { kind: "p", node: say("ได้ค่าคอม {rate}% ของทุกยอดเล่นของเพื่อนที่สมัครผ่านลิงก์หรือรหัสผู้แนะนำของคุณ เพื่อนเล่นได้หรือเสียก็ได้ค่าคอม ชวนได้ไม่จำกัด", { rate: pct(site.rewards.aff1Bp) }) },
            ...(site.rewards.aff2Bp > 0 ? [{ kind: "p" as const, node: say("เพื่อนที่เพื่อนของคุณชวนมา ได้อีก {rate}%", { rate: pct(site.rewards.aff2Bp) }) }] : []),
            ...(site.rewards.affiliateCapX > 0 ? [{ kind: "p" as const, node: say("ค่าคอมที่กดรับแล้ว ถอนได้สูงสุด {x} เท่าของยอดที่รับ", { x: site.rewards.affiliateCapX }) }] : []),
          ],
          actions: [{ label: t("รับลิงก์ชวนเพื่อน"), Icon: UserPlus, href: href("/#referral") }],
        })),
      );
    }
  }

  return items;
}
