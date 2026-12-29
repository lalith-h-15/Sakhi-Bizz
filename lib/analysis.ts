import { addDays, type Day, type Range } from "./dates";

// Compares two periods. Everything here is whole numbers from the database, and every rule is written down next to it.

const lastOfMonth = (day: Day) => addDays(day, 1).endsWith("-01");
function moveMonths(day: Day, months: number): Day {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const at = new Date(Date.UTC(year, month - 1 + months, 1));
  const days = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0)).getUTCDate();
  return `${at.toISOString().slice(0, 7)}-${String(Math.min(date, days)).padStart(2, "0")}`;
}

/** The days to compare with. A month that is still running is compared with the same days of the month before, not with all of it. */
export function earlierRange({ from, to }: Range): Range {
  if (from.endsWith("-01-01") && from.slice(0, 4) === to.slice(0, 4) && to.slice(5, 7) !== "01") return { from: moveMonths(from, -12), to: moveMonths(to, -12) };
  if (from.endsWith("-01") && from.slice(0, 7) === to.slice(0, 7) && from !== to) {
    const start = moveMonths(from, -1);
    return { from: start, to: lastOfMonth(to) ? addDays(from, -1) : moveMonths(to, -1) };
  }
  const length = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  // Up to a week is compared with the same weekdays.
  const step = length <= 7 ? 7 : length;
  return { from: addDays(from, -step), to: addDays(to, -step) };
}

export type Part = { name: string | null; orders: number; paise: number };
export type Figures = {
  salesPaise: number; orderCount: number; averagePaise: number | null;
  items: (Part & { id: string | null; kind: "product" | "service" | null; unit: string | null; category: string | null; quantityMilli: number })[];
  categories: Part[];
  methods: { method: "cash" | "upi" | "bank" | "other" | null; count: number; paise: number }[];
  bank: { undecidedIn: number; undecidedInPaise: number; undecidedOut: number; undecidedOutPaise: number };
};
/** Whole percent, rounded towards zero. Null when there was nothing before, because "more than nothing" has no percentage. */
export const change = (now: number, before: number): number | null => (before > 0 ? Math.trunc(((now - before) * 100) / before) : null);

export type Trend = "growing" | "declining" | "steady" | "new" | "stopped";
/** growing or declining: at least ten percent. */
export function trendOf(now: number, before: number): Trend {
  if (before === 0) return now > 0 ? "new" : "steady";
  if (now === 0) return "stopped";
  const percent = change(now, before)!;
  return percent >= 10 ? "growing" : percent <= -10 ? "declining" : "steady";
}
export type Compared = { key: string; name: string | null; paise: number; beforePaise: number; trend: Trend; percent: number | null };
export function compareParts<T extends Part & { id?: string | null }>(now: T[], before: T[]): Compared[] {
  const key = (part: T) => part.id ?? `name:${(part.name ?? "").trim().toLowerCase()}`;
  const old = new Map(before.map((part) => [key(part), part]));
  const all = [...now.map((part) => [part, old.get(key(part))] as const), ...before.filter((part) => !now.some((one) => key(one) === key(part))).map((part) => [undefined, part] as const)];
  return all.map(([one, was]) => {
    const [paise, beforePaise] = [one?.paise ?? 0, was?.paise ?? 0];
    return { key: key((one ?? was)!), name: (one ?? was)!.name, paise, beforePaise, trend: trendOf(paise, beforePaise), percent: change(paise, beforePaise) };
  });
}

export type Insight =
  | { say: "i_salesUp" | "i_salesDown"; percent: number; paise: number; beforePaise: number }
  | { say: "i_itemUp" | "i_itemDown"; name: string; percent: number; paise: number; beforePaise: number }
  | { say: "i_topItem"; name: string; percent: number; paise: number }
  | { say: "i_oneCustomer"; name: string; percent: number }
  | { say: "i_owed"; paise: number; name: string }
  | { say: "i_spentMore"; paise: number; receivedPaise: number }
  | { say: "i_noMethod"; count: number }
  | { say: "i_undecided"; count: number; paise: number };

type Money = { receivedPaise: number; expensePaise: number; refundPaise: number; incomePaise: number; duePaise: number; customers: { name: string; receivedPaise: number; duePaise: number }[] };

/** Short remarks, each with the numbers it rests on. A remark needs enough behind it, so one order is never a "trend". */
export function insights(now: Figures, before: Figures, money: Money): Insight[] {
  const list: Insight[] = [];
  const sales = change(now.salesPaise, before.salesPaise);
  const enough = now.orderCount >= 2 && before.orderCount >= 2;
  if (enough && sales !== null && Math.abs(sales) >= 10) list.push({ say: sales > 0 ? "i_salesUp" : "i_salesDown", percent: Math.abs(sales), paise: now.salesPaise, beforePaise: before.salesPaise });
  const items = compareParts(now.items, before.items).filter((item) => item.name && item.percent !== null && item.paise > 0);
  const orders = (key: string, figures: Figures) => figures.items.find((item) => (item.id ?? `name:${(item.name ?? "").trim().toLowerCase()}`) === key)?.orders ?? 0;
  const firm = items.filter(({ key }) => orders(key, now) + orders(key, before) >= 3);
  const up = firm.filter(({ trend }) => trend === "growing").toSorted((a, b) => b.paise - b.beforePaise - (a.paise - a.beforePaise))[0];
  const down = firm.filter(({ trend }) => trend === "declining").toSorted((a, b) => a.paise - a.beforePaise - (b.paise - b.beforePaise))[0];
  if (up) list.push({ say: "i_itemUp", name: up.name!, percent: up.percent!, paise: up.paise, beforePaise: up.beforePaise });
  if (down) list.push({ say: "i_itemDown", name: down.name!, percent: -down.percent!, paise: down.paise, beforePaise: down.beforePaise });
  const top = now.items[0];
  if (top?.name && now.items.length > 1 && now.salesPaise > 0) list.push({ say: "i_topItem", name: top.name, percent: Math.trunc((top.paise * 100) / now.salesPaise), paise: top.paise });
  const payer = money.customers.toSorted((a, b) => b.receivedPaise - a.receivedPaise)[0];
  if (payer && money.customers.filter(({ receivedPaise }) => receivedPaise > 0).length > 2 && payer.receivedPaise * 2 > money.receivedPaise) {
    list.push({ say: "i_oneCustomer", name: payer.name, percent: Math.trunc((payer.receivedPaise * 100) / money.receivedPaise) });
  }
  const debtor = money.customers.toSorted((a, b) => b.duePaise - a.duePaise)[0];
  if (debtor && debtor.duePaise > 0 && money.duePaise > 0) list.push({ say: "i_owed", paise: money.duePaise, name: debtor.name });
  const wentOut = money.expensePaise + money.refundPaise;
  if (wentOut > money.receivedPaise + money.incomePaise) list.push({ say: "i_spentMore", paise: wentOut, receivedPaise: money.receivedPaise + money.incomePaise });
  const silent = now.methods.find(({ method }) => method === null)?.count ?? 0;
  if (silent > 0) list.push({ say: "i_noMethod", count: silent });
  const { undecidedIn, undecidedOut, undecidedInPaise, undecidedOutPaise } = now.bank;
  if (undecidedIn + undecidedOut > 0) list.push({ say: "i_undecided", count: undecidedIn + undecidedOut, paise: undecidedInPaise + undecidedOutPaise });
  return list;
}
