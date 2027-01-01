import { words } from "./resolve";

export const UNITS = ["piece", "kg", "metre", "litre", "dozen", "hour", "day", "order"] as const;
export type Unit = (typeof UNITS)[number];
export const BUSINESS_TYPES = ["tailoring", "food", "beauty", "handicraft", "shop", "services", "farming", "manufacturing", "other"] as const;
export const ENTRY_WAYS = ["voice", "text", "assisted"] as const;

export type Listed = { id: string; name: string; otherNames: string | null; unit: Unit; pricePaise: number | null };

const single = (word: string) => (word.length > 3 ? word.replace(/s$/, "") : word);
/** Every item of her price list that fits what she said. It never picks one of several. */
export function findListed<T extends { name: string; otherNames: string | null }>(said: string | null, list: T[]): T[] {
  const spoken = words(said).map(single);
  if (spoken.length === 0) return [];
  const names = (item: T) => [item.name, ...(item.otherNames?.split(",") ?? [])].map((name) => words(name).map(single)).filter((name) => name.length > 0);
  const exact = list.filter((item) => names(item).some((name) => name.join(" ") === spoken.join(" ")));
  if (exact.length > 0) return exact;
  // "blouse" fits "Blouse stitching", and "silk blouse stitching" does too.
  return list.filter((item) => names(item).some((name) => spoken.every((word) => name.includes(word)) || name.every((word) => spoken.includes(word))));
}

/** Price times quantity in whole paise. The quantity is in thousandths, so half paise can appear and are rounded up. */
export const linePrice = (pricePaise: number, milli: number): number => Number((BigInt(pricePaise) * BigInt(milli) + 500n) / 1000n);

/** "2", "2.5" to thousandths. Null for anything else. */
export function readQuantity(text: string | null | undefined): number | null {
  const match = /^(\d{1,5})(?:\.(\d{1,3}))?$/.exec((text ?? "").trim());
  if (!match) return null;
  const milli = Number(match[1]) * 1000 + Number((match[2] ?? "").padEnd(3, "0"));
  return milli > 0 ? milli : null;
}
export const showQuantity = (milli: number): string => String(milli / 1000);
