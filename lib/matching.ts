import { linePrice, type Unit } from "./catalogue";
import type { Day } from "./dates";
import { findCustomers, soundsAlike, words } from "./resolve";

// Compares one movement of money from a statement with her own records. It is plain counting of facts, without any AI.
// It only ever suggests. An amount that fits proves nothing, so a suggestion never saves itself.

export type MatchRow = { on: Day; direction: "in" | "out"; amountPaise: number; reference: string | null; counterparty: string | null; description: string };
type Entry = { turnId: string; kind: "payment" | "income" | "expense" | "refund"; on: Day; amountPaise: number; customerId: string | null; item: string | null; method: "cash" | "upi" | "bank" | "other" | null };
type Order = { id: string; customerId: string; item: string; totalPaise: number; paidPaise: number; balancePaise: number; on: Day };
type Customer = { id: string; name: string; note: string | null; aliases: string[]; advancePaise: number };
type Listed = { id: string; name: string; otherNames: string | null; unit: Unit; pricePaise: number | null; pricedLater?: boolean };
export type MatchContext = { entries: Entry[]; orders: Order[]; customers: Customer[]; catalogue: Listed[]; rejected: string[] };

export type Reason =
  | "same_amount" | "whole_balance" | "part_of_balance" | "more_than_balance" | "list_price" | "list_price_times"
  | "same_day" | "near_day" | "same_name" | "alike_name" | "named_in_text" | "item_in_text";
export type Doubt = "only_amount" | "other_name" | "no_name" | "far_day" | "before_order" | "said_cash" | "price_later" | "several_fit";
export type Candidate = {
  key: string;
  /** entry: it is saved already. The others make a new entry when she agrees. */
  what: "entry" | "order" | "advance" | "sale" | "refund_order";
  turnId?: string;
  kind?: Entry["kind"];
  customer: { id: string; label: string } | null;
  orderId?: string;
  listedId?: string;
  item: string | null;
  on: Day | null;
  /** For an order: what is left to pay, and what stays over as an advance. For a sale: how many. */
  balancePaise?: number;
  restPaise?: number;
  milli?: number;
  reasons: Reason[];
  doubts: Doubt[];
  /** likely: the name and the amount fit, and nothing speaks against it. weak: only one thing fits. */
  strength: "likely" | "possible" | "weak";
};

const days = (a: Day, b: Day) => Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000);
const POINTS: Record<Reason, number> = {
  same_amount: 2, whole_balance: 2, part_of_balance: 0, more_than_balance: 0, list_price: 1, list_price_times: 0,
  same_day: 2, near_day: 1, same_name: 4, alike_name: 2, named_in_text: 3, item_in_text: 2,
};
const COST: Record<Doubt, number> = { only_amount: 0, other_name: 4, no_name: 0, far_day: 1, before_order: 1, said_cash: 3, price_later: 0, several_fit: 0 };
const label = (customer: Customer) => (customer.note ? `${customer.name}, ${customer.note}` : customer.name);

export function suggest(row: MatchRow, context: MatchContext): Candidate[] {
  const payer = row.counterparty;
  const text = new Set(words(`${row.description} ${payer ?? ""}`));
  const inText = (name: string | null) => {
    const all = words(name).filter((word) => word.length >= 3);
    return all.length > 0 && all.every((word) => text.has(word) || text.has(`${word}s`));
  };
  const byName = payer ? new Set(findCustomers([payer], context.customers).map(({ id }) => id)) : new Set<string>();
  const nameFacts = (customer: Customer | undefined): { reasons: Reason[]; doubts: Doubt[] } => {
    if (!customer) return { reasons: [], doubts: [] };
    const names = [customer.name, ...customer.aliases];
    if (byName.has(customer.id) || (payer && names.some((name) => words(name).length > 0 && words(name).every((word) => words(payer).includes(word))))) return { reasons: ["same_name"], doubts: [] };
    if (names.some(inText)) return { reasons: ["named_in_text"], doubts: [] };
    if (payer && names.some((name) => soundsAlike(name, payer) || words(payer).some((word) => soundsAlike(name, word)))) return { reasons: ["alike_name"], doubts: [] };
    return { reasons: [], doubts: [payer ? "other_name" : "no_name"] };
  };
  const dayFacts = (on: Day): { reasons: Reason[]; doubts: Doubt[] } => {
    const apart = Math.abs(days(row.on, on));
    return apart === 0 ? { reasons: ["same_day"], doubts: [] } : apart <= 3 ? { reasons: ["near_day"], doubts: [] } : { reasons: [], doubts: apart > 10 ? ["far_day"] : [] };
  };
  const person = (id: string | null) => context.customers.find((customer) => customer.id === id);
  const shown = (customer: Customer | undefined) => (customer ? { id: customer.id, label: label(customer) } : null);
  const found: Candidate[] = [];
  const add = (candidate: Omit<Candidate, "strength">) => {
    if (!context.rejected.includes(candidate.key)) found.push({ ...candidate, strength: "weak" });
  };

  // 1. She wrote it down already. Then no new money may appear.
  for (const entry of context.entries) {
    const customer = person(entry.customerId);
    const [name, day] = [nameFacts(customer), dayFacts(entry.on)];
    add({
      key: `entry:${entry.turnId}`, what: "entry", turnId: entry.turnId, kind: entry.kind, customer: shown(customer), item: entry.item, on: entry.on,
      reasons: ["same_amount", ...name.reasons, ...day.reasons, ...(inText(entry.item) ? (["item_in_text"] as const) : [])],
      doubts: [...name.doubts, ...day.doubts, ...(entry.method === "cash" ? (["said_cash"] as const) : [])],
    });
  }

  if (row.direction === "in") {
    // 2. An order that is not fully paid. A part or too much is only worth showing when something else points to the customer.
    for (const order of context.orders) {
      const customer = person(order.customerId);
      const name = nameFacts(customer);
      const item = inText(order.item);
      const whole = order.balancePaise === row.amountPaise;
      if (!whole && name.reasons.length === 0) continue;
      const day = dayFacts(order.on);
      add({
        key: `order:${order.id}`, what: "order", customer: shown(customer), orderId: order.id, item: order.item, on: order.on, balancePaise: order.balancePaise,
        restPaise: Math.max(0, row.amountPaise - order.balancePaise),
        reasons: [whole ? "whole_balance" : row.amountPaise < order.balancePaise ? "part_of_balance" : "more_than_balance", ...name.reasons, ...(item ? (["item_in_text"] as const) : []), ...day.reasons],
        doubts: [...name.doubts, ...(days(row.on, order.on) < 0 ? (["before_order"] as const) : [])],
      });
    }
    // 3. A customer she knows, without an order for it: money paid ahead.
    for (const customer of context.customers) {
      const name = nameFacts(customer);
      if (name.reasons.length > 0) add({ key: `advance:${customer.id}`, what: "advance", customer: shown(customer), item: null, on: null, reasons: name.reasons, doubts: [] });
    }
    // 4. Her own prices. Several things can cost the same, so every one of them is shown.
    const payerCustomer = context.customers.filter((customer) => nameFacts(customer).reasons.includes("same_name"));
    for (const listed of context.catalogue) {
      if (listed.pricePaise === null) continue;
      const item = [listed.name, ...(listed.otherNames?.split(",") ?? [])].some(inText);
      const times = [1, 2, 3, 4, 5].find((n) => linePrice(listed.pricePaise!, n * 1000) === row.amountPaise);
      if (!times || (times > 1 && !item)) continue;
      const one = payerCustomer.length === 1 ? payerCustomer[0] : undefined;
      add({
        key: `sale:${listed.id}`, what: "sale", customer: shown(one), listedId: listed.id, item: listed.name, on: null, milli: times * 1000,
        reasons: [times === 1 ? "list_price" : "list_price_times", ...(item ? (["item_in_text"] as const) : []), ...(one ? (["same_name"] as const) : [])], doubts: listed.pricedLater ? ["price_later"] : [],
      });
    }
  } else {
    // 5. Money given back on an order.
    for (const order of context.orders) {
      const customer = person(order.customerId);
      const name = nameFacts(customer);
      if (name.reasons.length === 0 || order.paidPaise < row.amountPaise) continue;
      add({ key: `refund:${order.id}`, what: "refund_order", customer: shown(customer), orderId: order.id, item: order.item, on: order.on, reasons: name.reasons, doubts: [] });
    }
  }

  const points = (one: Candidate) => one.reasons.reduce((sum, reason) => sum + POINTS[reason], 0) - one.doubts.reduce((sum, doubt) => sum + COST[doubt], 0) + (one.what === "entry" ? 1 : 0);
  const AMOUNT = new Set<Reason>(["same_amount", "whole_balance"]);
  const NAME = new Set<Reason>(["same_name", "named_in_text"]);
  const FITS = new Set<Reason>([...AMOUNT, "list_price", "list_price_times"]);
  for (const one of found) {
    const amount = one.reasons.some((reason) => AMOUNT.has(reason));
    const name = one.reasons.some((reason) => NAME.has(reason));
    if (one.reasons.every((reason) => FITS.has(reason))) one.doubts.push("only_amount");
    one.strength = amount && name && !one.doubts.some((doubt) => doubt === "said_cash" || doubt === "far_day" || doubt === "before_order") ? "likely" : points(one) >= 4 ? "possible" : "weak";
  }
  const sorted = found.toSorted((a, b) => points(b) - points(a) || a.key.localeCompare(b.key));
  // When two fit equally well, neither is put first in words. She has to look.
  const best = sorted[0];
  const equal = best ? sorted.filter((one) => points(one) === points(best)) : [];
  if (equal.length > 1) {
    for (const one of equal) {
      one.doubts.push("several_fit");
      if (one.strength === "likely") one.strength = "possible";
    }
  }
  return sorted.slice(0, 8);
}
