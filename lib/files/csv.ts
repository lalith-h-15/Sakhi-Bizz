/** Excel would run a text such as "=1+1" as a formula. A leading ' keeps it a text. */
const safe = (text: string) => (/^[\s]*[=+\-@\t\r]/.test(text) ? `'${text}` : text);

export function csv(rows: (string | number | null)[][]): string {
  const cell = (value: string | number | null) => (typeof value === "number" ? String(value) : value === null ? "" : `"${safe(value).replaceAll('"', '""')}"`);
  // With the mark at the start, Excel reads Kannada and Hindi correctly.
  return `\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}

/** Whole and exact, for a spreadsheet. */
export const plainRupees = (paise: number): number => Number(`${Math.trunc(paise / 100)}.${String(paise % 100).padStart(2, "0")}`);
