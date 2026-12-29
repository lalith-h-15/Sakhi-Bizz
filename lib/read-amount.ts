import { rupeesToPaise } from "./money";

/** "1,250", "₹1250" and "೧೨೫೦" all mean the same amount. */
export const plainNumber = (text: string): string =>
  text.replace(/[०-९೦-೯]/g, (digit) => String(digit.codePointAt(0)! - (digit >= "೦" ? 0x0ce6 : 0x0966))).replace(/[₹,\s]/g, "");
export const readAmount = (text: string): number | null => rupeesToPaise(plainNumber(text));
export const inRupees = (paise: number | null): string => (paise === null ? "" : paise % 100 ? (paise / 100).toFixed(2) : String(paise / 100));
