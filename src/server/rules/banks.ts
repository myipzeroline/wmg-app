/* A copy of the back office's bank list (../genz-console/src/domain/banks.ts): change both together. */
/** Bank codes as the back office stores them; names below. */
export interface Bank {
  code: string;
  /** OKLCH hue for the small bank badge. */
  hue: number;
}

export const BANKS: Bank[] = [
  { code: "aba", hue: 229 },
  { code: "acleda", hue: 112 },
  { code: "wing", hue: 128 },
  { code: "canadia", hue: 81 },
  { code: "prasac", hue: 82 },
  { code: "sathapana", hue: 250 },
  { code: "hattha", hue: 199 },
  { code: "cpbank", hue: 63 },
  { code: "ppcb", hue: 248 },
  { code: "chipmong", hue: 153 },
  { code: "woori", hue: 240 },
  { code: "ftb", hue: 258 },
  { code: "vattanac", hue: 269 },
  { code: "phillip", hue: 259 },
  { code: "maybank", hue: 94 },
  { code: "cimb", hue: 27 },
  { code: "shinhan", hue: 242 },
  { code: "jtrust", hue: 234 },
  { code: "rhb", hue: 227 },
  { code: "bred", hue: 256 },
];

export const bankByCode = (code: string | null | undefined) => BANKS.find((b) => b.code === code);

/**
 * Which banks members may pick when they link their account, and in what order (the back office's
 * bank list page; stored in settings as "banks"). Members already linked keep their bank either way.
 */
export type BankListSetting = { on: string[]; order: string[] };

/** Cambodia's banks, every one open to members until staff change the list; banks added since start switched off. */
export const DEFAULT_BANK_LIST: BankListSetting = {
  on: ["aba", "acleda", "wing", "canadia", "prasac", "sathapana", "hattha", "cpbank", "ppcb", "chipmong", "woori", "ftb", "vattanac", "phillip", "maybank", "cimb", "shinhan", "jtrust", "rhb", "bred"],
  order: [],
};

/** Every bank in the chosen order (banks the order does not mention follow in list order), each with whether members may pick it. */
export function bankList(setting: BankListSetting): (Bank & { on: boolean })[] {
  const rank = new Map<string, number>();
  for (const code of setting.order) if (!rank.has(code)) rank.set(code, rank.size);
  const on = new Set(setting.on);
  return BANKS.map((b, i) => ({ bank: { ...b, on: on.has(b.code) }, key: rank.get(b.code) ?? BANKS.length + i }))
    .sort((a, b) => a.key - b.key)
    .map((x) => x.bank);
}

/** The codes members may pick, in order. */
export const memberBanks = (setting: BankListSetting) => bankList(setting).flatMap((b) => (b.on ? [b.code] : []));

/** "xxx-x-x4567-x" style masking: keep the last 4 digits. */
export function maskAccount(account: string | null | undefined): string {
  if (!account) return "-";
  const digits = account.replace(/\D/g, "");
  return digits.length <= 4 ? digits : `${"•".repeat(Math.min(6, digits.length - 4))}${digits.slice(-4)}`;
}

export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "-";
  return phone.length >= 10 ? `${phone.slice(0, 3)}-xxx-${phone.slice(-4)}` : phone;
}

/** Each bank's name as it writes it (bank_names_and_sources.csv), the same in every language. */
export const BANK_NAMES: Record<string, string> = {
  aba: "ABA Bank",
  acleda: "ACLEDA Bank",
  wing: "Wing Bank (Cambodia)",
  canadia: "Canadia Bank",
  prasac: "KB Prasac Bank",
  sathapana: "Sathapana Bank",
  hattha: "Hattha Bank",
  cpbank: "Cambodia Post Bank",
  ppcb: "PPCBank",
  chipmong: "Chip Mong Bank",
  woori: "Woori Bank (Cambodia)",
  ftb: "FTB Bank",
  vattanac: "Vattanac Bank",
  phillip: "Phillip Bank",
  maybank: "Maybank (Cambodia)",
  cimb: "CIMB Bank",
  shinhan: "Shinhan Bank (Cambodia)",
  jtrust: "J Trust Royal Bank",
  rhb: "RHB Bank (Cambodia)",
  bred: "BRED Bank (Cambodia)",
};

/** Short names for the bank picker's tiles, the same in every language. */
export const BANK_SHORT: Record<string, string> = {
  aba: "ABA",
  acleda: "ACLEDA",
  wing: "Wing",
  canadia: "Canadia",
  prasac: "KB Prasac",
  sathapana: "Sathapana",
  hattha: "Hattha",
  cpbank: "Post Bank",
  ppcb: "PPCBank",
  chipmong: "Chip Mong",
  woori: "Woori",
  ftb: "FTB",
  vattanac: "Vattanac",
  phillip: "Phillip",
  maybank: "Maybank",
  cimb: "CIMB",
  shinhan: "Shinhan",
  jtrust: "J Trust",
  rhb: "RHB",
  bred: "BRED",
};
