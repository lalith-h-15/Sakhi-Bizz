// The kinds of business event, shared by the AI reader, the form she can fill in by hand, and the review list.

export const EVENT_KINDS = ["payment", "order", "use_advance", "order_change", "order_done", "order_cancel", "refund", "expense", "income", "customer"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export const CATEGORIES = ["materials", "transport", "rent", "electricity", "labour", "other"] as const;
export type Category = (typeof CATEGORIES)[number];
export const METHODS = ["cash", "upi", "bank", "other"] as const;
export type Method = (typeof METHODS)[number];

/** One event exactly as the AI reported it. Everything in it is a claim that is still to be checked. */
export type SaidEvent = {
  type: EventKind | "answer";
  customer_name: string | null;
  customer_name_latin: string | null;
  item: string | null;
  /** How many or how much, as plain digits. */
  quantity?: string | null;
  amount_rupees: string | null;
  advance_rupees: string | null;
  is_advance: boolean;
  day_said: string | null;
  due_said: string | null;
  category: Category | null;
  purpose: "business" | "personal" | "unsure";
  method: Method | null;
};
export type Said = { events: SaidEvent[]; otherOne: "none" | "customer" | "order"; unclear: string[] };

/** What the single-payment conversation works with. */
export type Extraction = {
  intent: "payment" | "use_advance" | "answer" | "other";
  several_payments: boolean;
  is_advance: boolean;
  other_one: "none" | "customer" | "order";
  customer_name: string | null;
  customer_name_latin: string | null;
  order_item: string | null;
  amount_rupees: string | null;
};

const PLAIN_DAY = new Set([null, "0 days ago"]);

/** A single payment of today, an answer, or nothing at all can go on as a conversation. Null when it needs the review list. */
export function asConversation(said: Said): Extraction | null {
  if (said.events.length > 1 || (said.events.length === 1 && said.unclear.length > 0)) return null;
  const event = said.events[0];
  const none: Extraction = {
    intent: "other", several_payments: false, is_advance: false, other_one: said.otherOne,
    customer_name: null, customer_name_latin: null, order_item: null, amount_rupees: null,
  };
  if (!event) return none;
  if (event.type !== "payment" && event.type !== "use_advance" && event.type !== "answer") return null;
  if (!PLAIN_DAY.has(event.day_said) || event.method) return null;
  return {
    ...none, intent: event.type, is_advance: event.is_advance, customer_name: event.customer_name,
    customer_name_latin: event.customer_name_latin, order_item: event.item, amount_rupees: event.amount_rupees,
  };
}
