// Business days are plain "2026-12-28" texts in Indian time. Only code works them out, never the AI.

export type Day = string;
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export function indiaToday(now = new Date()): Day {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
const utc = (day: Day) => new Date(`${day}T00:00:00Z`);
const text = (date: Date): Day => date.toISOString().slice(0, 10);

export function isDay(value: unknown): value is Day {
  return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(utc(value).getTime()) && text(utc(value)) === value;
}
export function addDays(day: Day, days: number): Day {
  const date = utc(day);
  date.setUTCDate(date.getUTCDate() + days);
  return text(date);
}
const monthStart = (day: Day): Day => `${day.slice(0, 7)}-01`;
function addMonths(day: Day, months: number): Day {
  const date = utc(monthStart(day));
  date.setUTCMonth(date.getUTCMonth() + months);
  return text(date);
}

/** A day that already happened. `said` is "2 days ago", "last monday", "12-25" or "2026-12-25". Null when it is not a past day. */
export function pastDay(said: string | null, today: Day): Day | null {
  if (said === null) return today;
  const word = said.trim().toLowerCase();
  const ago = /^(\d{1,3}) days? ago$/.exec(word);
  if (ago) return addDays(today, -Number(ago[1]));
  const weekday = WEEKDAYS.indexOf(/^last (\w+)$/.exec(word)?.[1] ?? "");
  if (weekday >= 0) return addDays(today, -((utc(today).getUTCDay() - weekday + 7) % 7 || 7));
  const day = calendarDay(word, today, -1);
  return day && day <= today && day >= addDays(today, -3650) ? day : null;
}

/** A day to come, such as a delivery. `said` is "in 3 days", "next friday", "12-31" or "2026-12-31". */
export function comingDay(said: string | null, today: Day): Day | null {
  if (said === null) return null;
  const word = said.trim().toLowerCase();
  const ahead = /^in (\d{1,3}) days?$/.exec(word);
  if (ahead) return addDays(today, Number(ahead[1]));
  const weekday = WEEKDAYS.indexOf(/^next (\w+)$/.exec(word)?.[1] ?? "");
  if (weekday >= 0) return addDays(today, (weekday - utc(today).getUTCDay() + 7) % 7 || 7);
  const day = calendarDay(word, today, 1);
  return day && day >= today && day <= addDays(today, 730) ? day : null;
}

/** Without a year, the nearest such day in the direction asked for. */
function calendarDay(word: string, today: Day, direction: 1 | -1): Day | null {
  if (isDay(word)) return word;
  if (!/^\d\d-\d\d$/.test(word)) return null;
  const year = Number(today.slice(0, 4));
  const thisYear = `${year}-${word}`;
  const fits = direction < 0 ? thisYear <= today : thisYear >= today;
  const day = fits ? thisYear : `${year + direction}-${word}`;
  return isDay(day) ? day : null;
}

export const PERIODS = ["today", "yesterday", "last7", "thisWeek", "lastWeek", "thisMonth", "lastMonth", "thisYear", "lastYear"] as const;
export type Period = (typeof PERIODS)[number];
export type Range = { from: Day; to: Day };

/** Weeks start on Monday. A period that is still running ends today. */
export function periodRange(period: Period, today: Day): Range {
  const monday = addDays(today, -((utc(today).getUTCDay() + 6) % 7));
  const year = Number(today.slice(0, 4));
  switch (period) {
    case "today": return { from: today, to: today };
    case "yesterday": return { from: addDays(today, -1), to: addDays(today, -1) };
    case "last7": return { from: addDays(today, -6), to: today };
    case "thisWeek": return { from: monday, to: today };
    case "lastWeek": return { from: addDays(monday, -7), to: addDays(monday, -1) };
    case "thisMonth": return { from: monthStart(today), to: today };
    case "lastMonth": return { from: addMonths(today, -1), to: addDays(monthStart(today), -1) };
    case "thisYear": return { from: `${year}-01-01`, to: today };
    case "lastYear": return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
  }
}

/** The month that holds this day, up to today. `month` is "2026-11". */
export function monthRange(month: string, today: Day): Range | null {
  const from = `${month}-01`;
  if (!isDay(from) || from > today) return null;
  const last = addDays(addMonths(from, 1), -1);
  return { from, to: last < today ? last : today };
}

/** The same length of time just before or after. A whole month moves by a month. */
export function shiftRange({ from, to }: Range, direction: 1 | -1, today: Day): Range | null {
  let next: Range;
  if (from.endsWith("-01") && from.slice(0, 7) === to.slice(0, 7) && (addDays(to, 1).endsWith("-01") || to === today)  && from !== to) {
    const start = addMonths(from, direction);
    next = { from: start, to: addDays(addMonths(start, 1), -1) };
  } else {
    const days = Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000) + 1;
    next = { from: addDays(from, days * direction), to: addDays(to, days * direction) };
  }
  if (next.from > today) return null;
  return { from: next.from, to: next.to > today ? today : next.to };
}

const LOCALE = { kn: "kn-IN-u-nu-latn", hi: "hi-IN-u-nu-latn", en: "en-IN" } as const;
/** Always day, month, year. Browsers and servers would otherwise order Kannada dates in different ways. */
export function showDay(day: Day, language: keyof typeof LOCALE, style: "short" | "long" = "short"): string {
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(LOCALE[language], { timeZone: "UTC", ...options }).format(utc(day));
  const date = `${Number(day.slice(8))} ${part({ month: style === "long" ? "long" : "short" })} ${day.slice(0, 4)}`;
  return style === "long" ? `${part({ weekday: "long" })}, ${date}` : date;
}
export function showTime(at: string, language: keyof typeof LOCALE): string {
  return new Intl.DateTimeFormat(LOCALE[language], { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(at));
}
