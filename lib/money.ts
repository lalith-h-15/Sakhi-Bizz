/** The database refuses larger amounts too. One crore rupees. */
export const MAX_PAISE = 1_000_000_000;

/** "1200" or "1200.50" to whole paise, without ever using fractions. Null when it is not an amount. */
export function rupeesToPaise(text: string): number | null {
  const match = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  const paise = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return paise >= 1 && paise <= MAX_PAISE ? paise : null;
}

export function formatRupees(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}
