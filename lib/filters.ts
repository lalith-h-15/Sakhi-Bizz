import type { HistoryFilter } from "./book";
import { indiaToday, isDay, monthRange, periodRange, PERIODS, type Period, type Range } from "./dates";
import { EVENT_KINDS } from "./events";

type Query = Record<string, string | undefined>;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const isId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/** The days a report covers. `bad` when what the address asks for is not possible. */
export function readRange(query: Query, fallback: Period, today = indiaToday()): Range & { period: Period | null; bad: boolean } {
  const { period, month, from, to } = query;
  if (month) {
    const range = monthRange(month, today);
    if (range) return { ...range, period: null, bad: false };
  } else if (from || to) {
    const range = { from: from || to!, to: to || from! };
    if (isDay(range.from) && isDay(range.to) && range.from <= range.to && range.from <= today) {
      return { from: range.from, to: range.to > today ? today : range.to, period: null, bad: false };
    }
  } else {
    const known = PERIODS.find((one) => one === period);
    if (known || !period) return { ...periodRange(known ?? fallback, today), period: known ?? fallback, bad: false };
  }
  return { ...periodRange("today", today), period: "today", bad: true };
}

/** What the history shows. Anything that makes no sense is left out. */
export function readFilter(query: Query): HistoryFilter {
  const { from, to, customer, kind, q, before } = query;
  const [on, seq] = before?.split("_") ?? [];
  const search = q?.trim();
  return {
    ...(isDay(from) && { from }),
    ...(isDay(to) && { to }),
    ...(isId(customer) && { customerId: customer }),
    ...(kind === "reversed" ? { status: "reversed" as const } : EVENT_KINDS.some((one) => one === kind) && { kinds: [kind!] }),
    ...(search && { search }),
    ...(isDay(on) && /^\d{1,15}$/.test(seq ?? "") && { before: { on, seq: Number(seq) } }),
  };
}
