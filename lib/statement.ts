import { addDays, isDay, type Day } from "./dates";
import { MAX_PAISE } from "./money";

// Reads a bank or UPI statement that she downloaded as CSV. Nothing is guessed in silence: a column or a date
// that could mean two things is reported, and she decides. No part of a statement goes to any AI service.

export const MAX_STATEMENT_BYTES = 1_000_000;
export const MAX_ROWS = 2_000;
export const FIELDS = ["date", "description", "reference", "counterparty", "amount", "type", "debit", "credit", "status"] as const;
export type Field = (typeof FIELDS)[number];
/** The number of the column for each field. */
export type Mapping = Partial<Record<Field, number>>;
export type DateOrder = "dmy" | "mdy";

export type StatementRow = {
  line: number;
  on: Day;
  direction: "in" | "out";
  amountPaise: number;
  reference: string | null;
  counterparty: string | null;
  description: string;
  fingerprint: string;
  /** Looks exactly like another row of this file, without a reference to tell them apart. */
  twin: boolean;
};
export type RowProblem = "bad_date" | "future_date" | "no_amount" | "bad_amount" | "zero_amount" | "too_large" | "both_ways" | "no_direction" | "failed_payment" | "columns" | "same_in_file";
export type FileProblem = "empty" | "not_csv" | "excel" | "too_many" | "no_header" | "too_big";
export type Statement = {
  headers: string[];
  /** The first lines as they are in the file. */
  sample: string[][];
  mapping: Mapping;
  /** What is still missing or unclear before anything can be read. */
  needs: ("date" | "amount" | "direction" | "date_order")[];
  dateOrder: DateOrder | null;
  rows: StatementRow[];
  skipped: { line: number; why: RowProblem }[];
};

// ---------------------------------------------------------------- the file

/** The text of the file, or why it cannot be one. */
export function readText(bytes: Uint8Array): { text: string } | { problem: FileProblem } {
  if (bytes.length === 0) return { problem: "empty" };
  if (bytes.length > MAX_STATEMENT_BYTES) return { problem: "too_big" };
  // Excel files are zip files, or start with this older mark. Some banks name them .csv.
  if ((bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) return { problem: "excel" };
  let text: string;
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) text = new TextDecoder(bytes[0] === 0xff ? "utf-16le" : "utf-16be").decode(bytes);
  else {
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("windows-1252").decode(bytes);
    }
  }
  text = text.replace(/^\uFEFF/, "");
  // Such characters mean that this is not text at all.
  // oxlint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000e-\u001f]/.test(text) || /^\s*(%PDF|<(!doctype|html|\?xml))/i.test(text)) return { problem: "not_csv" };
  return text.trim() ? { text } : { problem: "empty" };
}

type Line = { line: number; cells: string[] };

/** Splits into cells. Quoted cells can hold the separator, line breaks and doubled quotes. Null when a quote never ends. */
function split(text: string, separator: string): Line[] | null {
  const lines: Line[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let start = 1;
  const endLine = () => {
    cells.push(cell.trim());
    if (cells.some(Boolean)) lines.push({ line: start, cells });
    cells = [];
    cell = "";
  };
  for (let at = 0; at < text.length; at++) {
    const char = text[at]!;
    if (char === "\n") line++;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[at + 1] === '"') {
        cell += '"';
        at++;
      } else quoted = false;
    } else if (char === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (char === separator) {
      cells.push(cell.trim());
      cell = "";
    } else if (char === "\n") {
      endLine();
      start = line;
    } else if (char !== "\r") cell += char;
  }
  if (quoted) return null;
  endLine();
  return lines;
}

// ---------------------------------------------------------------- the columns

const plain = (text: string) => text.toLowerCase().replace(/[^a-z]+/g, " ").trim();
const NAMES: Record<Field, RegExp> = {
  date: /^((txn|tran|trans|transaction|value|post|posting|payment|booking) )?date( time| and time)?( ist)?$|^(completed|created) (at|on)$/,
  description: /^(transaction |txn |tran |payment )?(narration|particulars?|description|remarks?|details?|note|notes|message)$/,
  reference: /^(upi |bank |transaction |txn |tran |payment )?(ref(erence)?|utr|rrn|id)( (no|number|id|num))?$|^(chq|cheque) (no )?(ref|reference)( no| number)?$|^ref(erence)? no (chq|cheque) no$|^utr (no|number)$|^upi (ref|reference|transaction) (id|no|number)$/,
  counterparty: /^((payer|payee|counterparty|beneficiary|sender|receiver|merchant)( payee| payer| receiver| sender)?( name)?|paid to|received from|name|to from|from to|paid to received from)$/,
  amount: /^(transaction |txn |tran )?amount( (in )?(inr|rs|rupees))?$|^(inr|value)$/,
  type: /^(dr cr|cr dr|d c|type|(transaction|txn|tran|payment) type|debit credit|credit debit|direction|indicator)$/,
  debit: /^(withdrawals?|debits?|dr|paid out|money out|sent)( (amount|amt))?( (dr|inr|rs|in inr|in rs))?$/,
  credit: /^(deposits?|credits?|cr|paid in|money in|received)( (amount|amt))?( (cr|inr|rs|in inr|in rs))?$/,
  status: /^(transaction |txn |payment )?status$/,
};

function guessMapping(headers: string[]): Mapping {
  const names = headers.map(plain);
  const mapping: Mapping = {};
  for (const field of FIELDS) {
    const fits = names.flatMap((name, at) => (NAMES[field].test(name) ? [at] : []));
    // Two dates are normal: the day of the payment, and the day the bank booked it. The first is meant.
    const best = field === "date" ? (fits.find((at) => /^(txn|tran|trans|transaction|payment)|^date/.test(names[at]!)) ?? fits[0]) : fits[0];
    if (best !== undefined && !Object.values(mapping).includes(best)) mapping[field] = best;
  }
  return mapping;
}
const isHeader = (mapping: Mapping) => mapping.date !== undefined && (mapping.amount !== undefined || mapping.debit !== undefined || mapping.credit !== undefined);

// ---------------------------------------------------------------- the cells

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const two = (n: number) => String(n).padStart(2, "0");
type SaidDate = { day: Day } | { a: number; b: number; year: number } | null;

function readDate(cell: string): SaidDate {
  const text = cell.trim().replace(/[T,]?\s*\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*([ap]\.?m\.?)?(\s*(z|ist|[+-]\d\d:?\d\d))?$/i, "").trim();
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  const full = (year: number, month: number, day: number): SaidDate => {
    const value = `${year}-${two(month)}-${two(day)}`;
    return isDay(value) ? { day: value } : null;
  };
  if (iso) return full(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const year = (said: string) => (said.length === 2 ? 2000 + Number(said) : Number(said));
  const named = /^(\d{1,2})[-/ .]*([a-z]{3})[a-z]*[-/ .,]*(\d{2}|\d{4})$/i.exec(text) ?? null;
  if (named) return full(year(named[3]!), MONTHS.indexOf(named[2]!.toLowerCase()) + 1, Number(named[1]));
  const american = /^([a-z]{3})[a-z]*[ .-]*(\d{1,2})[ ,.-]+(\d{4})$/i.exec(text);
  if (american) return full(Number(american[3]), MONTHS.indexOf(american[1]!.toLowerCase()) + 1, Number(american[2]));
  const numbers = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})$/.exec(text);
  return numbers ? { a: Number(numbers[1]), b: Number(numbers[2]), year: year(numbers[3]!) } : null;
}

/** "1,250.50 Cr", "(500)", "₹ -20" to whole paise and what the sign says. Undefined for an empty cell, null for something else. */
export function readMoney(cell: string | undefined): { paise: number; sign: "in" | "out" | null; large: boolean } | null | undefined {
  let text = (cell ?? "").trim();
  if (!text || /^[-–]+$/.test(text)) return undefined;
  let sign: "in" | "out" | null = null;
  const brackets = /^\((.*)\)$/.exec(text);
  if (brackets) [text, sign] = [brackets[1]!.trim(), "out"];
  text = text.replace(/₹|\bINR\b|\bRs\b\.?/gi, "").trim();
  const mark = /\b(cr|dr)\.?$/i.exec(text) ?? /(cr|dr)$/i.exec(text);
  if (mark) [text, sign] = [text.slice(0, mark.index).trim(), mark[1]!.toLowerCase() === "cr" ? "in" : "out"];
  const lead = /^([+\-−])\s*(.*)$/.exec(text);
  if (lead) [text, sign] = [lead[2]!.replace(/₹/g, "").trim(), lead[1] === "+" ? "in" : "out"];
  // Commas only where Indian or international grouping puts them.
  if (!/^(\d+|\d{1,3}(,\d{2,3})*,\d{3})(\.\d{1,2})?$/.test(text)) return null;
  const [whole, part = ""] = text.replaceAll(",", "").split(".");
  if (whole!.length > 12) return { paise: 0, sign, large: true };
  const paise = Number(whole) * 100 + Number(part.padEnd(2, "0"));
  return { paise, sign, large: paise > MAX_PAISE };
}

function readDirection(cell: string | undefined): "in" | "out" | null {
  const word = plain(cell ?? "");
  if (/^(cr|c|credit|credited|received|receive|in|incoming|deposit|money received)$/.test(word)) return "in";
  return /^(dr|d|debit|debited|paid|sent|send|out|outgoing|withdrawal|money sent|pay)$/.test(word) ? "out" : null;
}

const dots = (digits: string) => `${"•".repeat(4)}${digits.slice(-4)}`;
/** 91 and an Indian mobile number has twelve digits, like a UPI reference. */
const PHONE_91 = /^91[6-9]\d{9}$/;
/**
 * Hides mobile, account and card numbers, all but the last four digits, also when they are written with spaces.
 * A UPI reference has twelve digits and stays. Where the reference of the line is known, only that one stays.
 */
export function hidePrivate(text: string, reference?: string | null): string {
  const stays = (digits: string) => (reference === undefined ? digits.length === 12 && !PHONE_91.test(digits) : digits === reference);
  return text
    .replace(/(?<!\d)(?:\+?91[ -]?)?[6-9]\d{4}[ -]\d{5}(?!\d)|(?<!\d)\d{4}(?:[ -]\d{4}){2,4}(?!\d)/g, (written) => dots(written.replace(/\D/g, "")))
    .replace(/\d{10,}/g, (digits) => (stays(digits) ? digits : dots(digits)));
}

const NOT_A_NAME = /^(upi|neft|imps|rtgs|ach|nach|pos|atm|cr|dr|p2p|p2m|p2a|inb|mob|mb|to|from|by|transfer|payment|paid|received|self|na|null|ref|utr|txn|bank|cash|deposit|withdrawal|interest|int|chrg|charges?|collect|pay|no remarks?|sent|using|phonepe|gpay|google pay|paytm)$/i;
/** The name inside lines such as "UPI/CR/412345678901/SHAKER/YESB/shaker@ybl/Payment". Null when there is no clear one. */
export function nameInside(description: string): string | null {
  const told = /^(?:paid to|sent to|received from|transfer (?:to|from)|money (?:sent to|received from))\s+(.+)$/i.exec(description.trim());
  if (told) return told[1]!.trim().slice(0, 80) || null;
  if (!/^\s*(upi|neft|imps|rtgs)\b/i.test(description)) return null;
  const parts = description.split(description.includes("/") ? "/" : "-").map((part) => part.trim());
  const name = parts.find((part) => /\p{L}{3}/u.test(part) && !/[@\d]/.test(part) && !NOT_A_NAME.test(part) && !/^[A-Z]{4}$/.test(part) && part !== parts.at(0));
  return name?.slice(0, 80) ?? null;
}
const cleanReference = (cell: string | undefined): string | null => {
  const text = (cell ?? "").replace(/^['"`+]+/, "").replace(/\s+/g, "").toUpperCase();
  // A column full of zeros or dashes means that there is none.
  return /[A-Z1-9]/.test(text) && text.length >= 4 ? text.slice(0, 60) : null;
};

/** Twelve digits that begin with 91 are a phone number, unless the first four fit the year and the day, as in real UPI references. */
function isPhone(digits: string, on: Day): boolean {
  if (!PHONE_91.test(digits)) return false;
  const dayOfYear = Math.round((Date.parse(on) - Date.parse(`${on.slice(0, 4)}-01-01`)) / 86_400_000) + 1;
  return !(on[3] === "9" && Math.abs(Number(digits.slice(1, 4)) - dayOfYear) <= 3);
}
/** The number that UPI and IMPS give one payment. The bank can write zeros or the way of paying in front of it. */
function paymentNumber(cell: string | null, written: string, on: Day): string | null {
  const told = /^(?:(?:UPI|IMPS|RRN|UTR|REF)[-:/.]*)?0*([1-9]\d{11})$/.exec(cell ?? "")?.[1];
  if (told && !isPhone(told, on)) return told;
  // NEFT and RTGS lines hold account numbers, but no such number.
  if (/\b(neft|rtgs|ach|nach)\b/i.test(written) && !/\b(upi|imps)\b/i.test(written)) return null;
  for (const { 0: digits, index } of written.matchAll(/(?<!\d)[1-9]\d{11}(?!\d)/g)) {
    if (!isPhone(digits, on) && !/(a\/?c|acct?|account)( ?(no|number))?[ .:-]*$/i.test(written.slice(0, index))) return digits;
  }
  return null;
}
/** Accounts and phone numbers in the reference column are hidden too. Other references stay as they are. */
const hideReference = (text: string) => {
  const whole = text.replaceAll("-", "");
  return /^(A\/?C|ACCT?|ACCOUNT|SB|CA)?[:/.]*\d{10,}$/.test(whole) || /^\D*(91)?[6-9]\d{9}$/.test(whole) ? dots(whole) : text;
};
/** Something like HDFCN52026121312345. Words such as CASH, and short or repeated numbers, tell no two payments apart. */
const isUnique = (text: string) => text.length >= 12 && /[A-Z]/.test(text) && /\d/.test(text);
const DONE = /^((transaction|txn|payment) )?(is )?(success|successful|successfully|succeeded|complete|completed|paid|received|credited|debited|settled|processed|done|ok)( successful(ly)?)?$/;

// ---------------------------------------------------------------- the whole statement

export type Options = { mapping?: Mapping; dateOrder?: DateOrder | null; today: Day };

export function readStatement(text: string, { mapping: chosen, dateOrder: wanted, today }: Options): Statement | { problem: FileProblem } {
  const first = text.split("\n").filter((line) => line.trim()).slice(0, 40);
  // The separator that gives the most lines with the same, largest number of cells.
  const readings = [",", ";", "\t", "|"].map((separator) => split(text, separator));
  const width = (lines: Line[] | null) => {
    const sizes = (lines ?? []).slice(0, 60).map(({ cells }) => cells.length).toSorted((a, b) => b - a);
    return sizes[Math.min(2, sizes.length - 1)] ?? 0;
  };
  const lines = readings.toSorted((a, b) => width(b) - width(a))[0];
  if (!lines || width(lines) < 2 || first.length < 2) return { problem: lines && lines.length === 0 ? "empty" : "not_csv" };

  // Banks write their address and the account above the table.
  let head = lines.findIndex(({ cells }, at) => at < 60 && isHeader(guessMapping(cells)));
  if (head < 0) {
    if (!chosen) {
      // Shown to her as it is, so she can say which column is which.
      head = lines.findIndex(({ cells }) => cells.length >= 3 && cells.every((cell) => readDate(cell) === null));
      if (head < 0) return { problem: "no_header" };
    } else head = Math.max(0, lines.findIndex(({ cells }) => cells.length >= 3));
  }
  const headers = lines[head]!.cells;
  const mapping = chosen ?? guessMapping(headers);
  const body = lines.slice(head + 1);
  if (body.length > MAX_ROWS) return { problem: "too_many" };

  const cell = (line: Line, field: Field): string | undefined => (mapping[field] === undefined ? undefined : line.cells[mapping[field]]);
  const dates = body.map((line) => readDate(cell(line, "date") ?? ""));
  const open = dates.filter((date): date is { a: number; b: number; year: number } => date !== null && "a" in date);
  const dayFirst = open.some(({ a }) => a > 12);
  const monthFirst = open.some(({ b }) => b > 12);
  const dateOrder = wanted ?? (dayFirst && !monthFirst ? "dmy" : monthFirst && !dayFirst ? "mdy" : null);

  const signs = mapping.amount !== undefined && body.some((line) => readMoney(cell(line, "amount"))?.sign);
  const needs: Statement["needs"] = [];
  if (mapping.date === undefined) needs.push("date");
  else if (open.length > 0 && !dateOrder) needs.push("date_order");
  if (mapping.amount === undefined && mapping.debit === undefined && mapping.credit === undefined) needs.push("amount");
  else if (mapping.amount !== undefined && mapping.type === undefined && mapping.debit === undefined && !signs) needs.push("direction");
  const result: Statement = { headers, sample: body.slice(0, 5).map(({ cells }) => cells), mapping, needs, dateOrder, rows: [], skipped: [] };
  if (needs.length > 0) return result;

  const read: (Omit<StatementRow, "fingerprint" | "twin"> & { number: string | null; words: string })[] = [];
  body.forEach((line, at) => {
    const skip = (why: RowProblem) => void result.skipped.push({ line: line.line, why });
    const said = dates[at]!;
    const filled = line.cells.filter(Boolean).length;
    // Totals and closing remarks under the table have no date and few cells.
    if (said === null && filled <= 2) return;
    if (line.cells.length < headers.length - 2) return skip("columns");
    if (said === null) return skip("bad_date");
    const [month, day] = "a" in said ? (dateOrder === "mdy" ? [said.a, said.b] : [said.b, said.a]) : [0, 0];
    const on = "day" in said ? said.day : `${said.year}-${two(month)}-${two(day)}`;
    if (!isDay(on) || on < addDays(today, -3650)) return skip("bad_date");
    if (on > today) return skip("future_date");
    // Only a payment that is said to be finished counts. Every other word is listed for her as not finished.
    const status = (cell(line, "status") ?? "").trim();
    if (status && !DONE.test(plain(status))) return skip("failed_payment");

    let money: ReturnType<typeof readMoney>;
    let direction: "in" | "out" | null;
    if (mapping.debit !== undefined || mapping.credit !== undefined) {
      const out = readMoney(cell(line, "debit"));
      const into = readMoney(cell(line, "credit"));
      if (out === null || into === null) return skip("bad_amount");
      // Many banks write 0.00 in the column that does not apply.
      const [hasOut, hasIn] = [(out?.paise ?? 0) > 0 || out?.large, (into?.paise ?? 0) > 0 || into?.large];
      if (hasOut && hasIn) return skip("both_ways");
      money = hasOut ? out : hasIn ? into : (out ?? into);
      direction = hasOut ? "out" : "in";
    } else {
      money = readMoney(cell(line, "amount"));
      direction = readDirection(cell(line, "type")) ?? money?.sign ?? (signs && mapping.type === undefined ? "in" : null);
    }
    if (money === undefined) return skip("no_amount");
    if (money === null) return skip("bad_amount");
    if (money.large) return skip("too_large");
    if (money.paise === 0) return skip("zero_amount");
    if (!direction) return skip("no_direction");

    const written = (cell(line, "description") ?? "").replace(/\s+/g, " ").trim();
    const told = cleanReference(cell(line, "reference"));
    const number = paymentNumber(told, written, on);
    const counterparty = hidePrivate((cell(line, "counterparty") ?? "").replace(/\s+/g, " ").trim() || (nameInside(written) ?? ""), number).slice(0, 80) || null;
    read.push({ line: line.line, on, direction, amountPaise: money.paise, reference: number ?? (told && hideReference(told)), counterparty,
      description: hidePrivate(written, number).slice(0, 300), number, words: plain(`${counterparty ?? ""} ${written}`).slice(0, 100) });
  });

  // The bank and the UPI app give the same payment the same number, so it is recognised across both files, also when they book it on two days.
  const days = new Map<string, Day[]>();
  const same = (row: (typeof read)[number]) => `ref|${row.number}|${row.direction}|${row.amountPaise}`;
  for (const row of read) if (row.number) days.set(same(row), [...(days.get(same(row)) ?? []), row.on]);
  const marks = new Map<string, number>();
  for (const { number, words, ...row } of read) {
    const on = number ? days.get(same({ number, words, ...row }))!.toSorted() : [];
    // The same number and amount in different weeks is an account or a standing order. Those are payments of their own.
    const once = number !== null && on.at(-1)! <= addDays(on[0]!, 5);
    const unique = number !== null || (row.reference !== null && isUnique(row.reference));
    // Everything else is only the same on the same day. Two equal lines without a clear reference are counted: the second is a second payment, not a copy.
    const base = once ? same({ number, words, ...row }) : `${unique ? "id" : "row"}|${row.on}|${row.direction}|${row.amountPaise}|${unique ? row.reference : `${row.reference ?? ""}|${words}`}`;
    const count = (marks.get(base) ?? 0) + 1;
    marks.set(base, count);
    if (unique && count > 1) result.skipped.push({ line: row.line, why: "same_in_file" });
    else result.rows.push({ ...row, fingerprint: unique ? base : `${base}|${count}`, twin: !unique && count > 1 });
  }
  result.skipped.sort((one, other) => one.line - other.line);
  return result;
}
