import type { Post } from "./batch";
import { findListed, linePrice } from "./catalogue";
import type { Category } from "./events";
import { suggest, type MatchContext, type MatchRow } from "./matching";
import { findCustomers } from "./resolve";

// Turns what she tapped or filled in for one row of a statement into entries the database can save.
// The amount, the day and the way of paying always come from the statement, inside the database.

export type RowForm = {
  kind: "sale" | "order_payment" | "advance" | "income" | "expense" | "refund";
  customerId: string | null;
  newName: string | null;
  orderId: string | null;
  item: string | null;
  listedId: string | null;
  quantityMilli: number | null;
  /** The full price, when it is not what was paid. */
  pricePaise: number | null;
  category: Category | null;
  /** She agreed that what is left over stays as an advance. */
  rest: boolean;
};
export type RowItem = { id: string; post: Post };
export type Built = { items: RowItem[] } | { problem: "need_customer" | "need_item" | "need_order" | "name_known" | "rest" | "gone" | "bad_amount" };
type Context = MatchContext & { row: MatchRow };

const EMPTY: Omit<Post, "kind" | "on"> = {
  amountPaise: null, item: null, customerId: null, newCustomer: null, newKey: null, aliases: [], remember: null, orderId: null, forItem: null,
  restAsAdvance: false, dueOn: null, method: null, category: null,
};

export function fromForm(form: RowForm, context: Context, newId: () => string): Built {
  const { row } = context;
  const incoming = row.direction === "in";
  if (incoming === (form.kind === "expense" || form.kind === "refund")) return { problem: "gone" };
  const post = (more: Partial<Post> & Pick<Post, "kind">): RowItem => ({ id: newId(), post: { ...EMPTY, on: row.on, amountPaise: row.amountPaise, ...more } });

  if (form.kind === "income") return form.item ? { items: [post({ kind: "income", item: form.item })] } : { problem: "need_item" };
  if (form.kind === "expense") {
    if (!form.item && (form.category ?? "other") === "other") return { problem: "need_item" };
    return { items: [post({ kind: "expense", item: form.item, category: form.category ?? "other" })] };
  }

  let who: Pick<Post, "customerId" | "newCustomer" | "newKey">;
  if (form.customerId) {
    if (!context.customers.some(({ id }) => id === form.customerId)) return { problem: "gone" };
    who = { customerId: form.customerId, newCustomer: null, newKey: null };
  } else if (form.newName && form.kind !== "order_payment" && form.kind !== "refund") {
    // Someone of this name is there already. She has to say which one, so nobody gets a second book by accident.
    if (findCustomers([form.newName], context.customers).length > 0) return { problem: "name_known" };
    who = { customerId: null, newCustomer: form.newName, newKey: form.newName.toLowerCase() };
  } else return { problem: "need_customer" };

  if (form.kind === "advance") return { items: [post({ kind: "payment", ...who })] };
  const order = context.orders.find(({ id, customerId }) => id === form.orderId && customerId === form.customerId);
  if (form.kind === "refund") {
    if (form.orderId && !order) return { problem: "gone" };
    return { items: [post({ kind: "refund", ...who, orderId: order?.id ?? null })] };
  }
  if (form.kind === "order_payment") {
    if (!order) return { problem: "need_order" };
    if (row.amountPaise > order.balancePaise && !form.rest) return { problem: "rest" };
    return { items: [post({ kind: "payment", ...who, orderId: order.id, restAsAdvance: row.amountPaise > order.balancePaise })] };
  }

  const listed = context.catalogue.find(({ id }) => id === form.listedId);
  const item = form.item ?? listed?.name ?? null;
  if (!item) return { problem: "need_item" };
  const price = form.pricePaise ?? row.amountPaise;
  if (price < 1) return { problem: "bad_amount" };
  if (row.amountPaise > price && !form.rest) return { problem: "rest" };
  const sold = post({ kind: "order", ...who, item, amountPaise: price, catalogueItemId: form.listedId ? (listed?.id ?? null) : (form.item ? onlyOne(form.item, context) : null), quantityMilli: form.quantityMilli });
  return { items: [sold, post({ kind: "payment", ...who, forItem: sold.id, restAsAdvance: row.amountPaise > price })] };
}
const onlyOne = (item: string, context: Context) => {
  const fitting = findListed(item, context.catalogue);
  return fitting.length === 1 ? fitting[0]!.id : null;
};

/** A suggestion she tapped. It is worked out again here, so what the browser sends is only its name. */
export function fromSuggestion(key: string, rest: boolean, customer: { customerId: string | null; newName: string | null }, context: Context, newId: () => string): Built | { link: string } {
  const one = suggest(context.row, context).find((candidate) => candidate.key === key);
  if (!one) return { problem: "gone" };
  if (one.what === "entry") return { link: one.turnId! };
  const form: RowForm = {
    kind: "advance", customerId: one.customer?.id ?? customer.customerId, newName: one.customer ? null : customer.newName, orderId: one.orderId ?? null,
    item: null, listedId: one.listedId ?? null, quantityMilli: one.milli ?? null, pricePaise: null, category: null, rest,
  };
  if (one.what === "order") return fromForm({ ...form, kind: "order_payment" }, context, newId);
  if (one.what === "refund_order") return fromForm({ ...form, kind: "refund" }, context, newId);
  if (one.what === "sale") {
    const price = context.catalogue.find(({ id }) => id === one.listedId)?.pricePaise;
    return fromForm({ ...form, kind: "sale", pricePaise: price ? linePrice(price, one.milli ?? 1000) : null }, context, newId);
  }
  return fromForm(form, context, newId);
}
