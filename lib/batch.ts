import type { BatchChoice, BatchItem, BatchQuestion, BookEvent } from "./batch-types";
import { findListed, linePrice, readQuantity, type Unit } from "./catalogue";
import { comingDay, pastDay, type Day } from "./dates";
import type { EventKind, Said, SaidEvent } from "./events";
import { rupeesToPaise } from "./money";
import { findCustomers, findOrders, label, soundsAlike, words } from "./resolve";

// Turns what she said into entries that can be saved, or into one question each. Only code decides here:
// which customer, which order, what is still owed. The database checks all of it again before anything is saved.

export type ContextCustomer = { id: string; name: string; note: string | null; aliases: string[]; advancePaise: number };
export type ContextOrder = { id: string; customerId: string; item: string; totalPaise: number; paidPaise: number; balancePaise: number; status: "open" | "done" | "cancelled" };
export type Recent = { kind: string; customerId: string | null; amountPaise: number | null; on: string; item: string | null; category: string | null; at: string };
/** One line of her price list. The newest price comes first. */
export type ContextListed = { id: string; name: string; otherNames: string | null; unit: Unit; prices: { paise: number; from: Day }[] };
export type Book = { today: Day; customers: ContextCustomer[]; orders: ContextOrder[]; recent: Recent[]; catalogue?: ContextListed[] };

/** Her answers so far. They are kept apart from what she said, so a changed record asks again instead of guessing. */
export type Picks = {
  customerId?: string;
  /** A customer this list will add. */
  newKey?: string;
  isNew?: true;
  /** An order id, "item:<id>" for an order on this list, or "none". */
  orderId?: string;
  rest?: true;
  most?: true;
  another?: true;
  business?: true;
  /** Something on her price list. */
  listedId?: string;
  /** She took the price from the list. */
  listPrice?: true;
};
type Pick = Picks | { drop: true } | { sale: true };

/** What the database reads when she confirms. Missing while there is a question. */
export type Post = {
  kind: EventKind;
  on: Day;
  amountPaise: number | null;
  item: string | null;
  customerId: string | null;
  newCustomer: string | null;
  newKey: string | null;
  aliases: string[];
  remember: string | null;
  orderId: string | null;
  forItem: string | null;
  restAsAdvance: boolean;
  dueOn: Day | null;
  method: BookEvent["method"];
  category: BookEvent["category"];
  catalogueItemId?: string | null;
  quantityMilli?: number | null;
};

export type StoredItem = {
  id: string;
  /** Her words, kept with the entry for good. */
  said: string;
  inputKind: "voice" | "typed";
  event: BookEvent;
  picks: Picks;
  /** Money paid together with an order on this list. */
  forItem: string | null;
  post?: Post | null;
};
export type Resolved = { view: BatchItem; post: Post | null; options: { show: BatchChoice; pick: Pick }[] };

const NEEDS_CUSTOMER = (type: EventKind) => type !== "expense" && type !== "income";
const NEEDS_AMOUNT = (type: EventKind) => !["customer", "order_done", "order_cancel", "use_advance"].includes(type);
/** The database saves in this order too, so an order exists before the money for it arrives. */
const RANK: EventKind[] = ["customer", "order", "order_change", "payment", "use_advance", "order_done", "order_cancel", "refund", "income", "expense"];

const clean = (text: string | null) => text?.trim().slice(0, 80) || null;

/** Works out days and money. An order with an advance becomes two entries: the order, and the money for it. */
export function readEvents(events: SaidEvent[], said: string, inputKind: StoredItem["inputKind"], today: Day, newId: () => string): StoredItem[] {
  return events.flatMap((heard) => {
    if (heard.type === "answer") return [];
    const event: BookEvent = {
      type: heard.type,
      name: NEEDS_CUSTOMER(heard.type) ? clean(heard.customer_name ?? heard.customer_name_latin) : null,
      latin: NEEDS_CUSTOMER(heard.type) ? clean(heard.customer_name_latin) : null,
      item: clean(heard.item),
      ...(heard.type === "order" && { quantityMilli: readQuantity(heard.quantity) }),
      amountPaise: heard.amount_rupees === null ? null : rupeesToPaise(heard.amount_rupees),
      isAdvance: heard.type === "payment" && heard.is_advance,
      on: pastDay(heard.day_said, today),
      dueOn: heard.type === "order" ? comingDay(heard.due_said, today) : null,
      category: heard.type === "expense" ? (heard.category ?? "other") : null,
      purpose: heard.type === "expense" ? heard.purpose : "business",
      method: heard.method,
    };
    const item: StoredItem = { id: newId(), said, inputKind, event, picks: {}, forItem: null };
    const advance = heard.type === "order" && heard.advance_rupees !== null ? rupeesToPaise(heard.advance_rupees) : null;
    if (advance === null) return [item];
    const paid: BookEvent = { ...event, type: "payment", amountPaise: advance, isAdvance: true, dueOn: null };
    return [{ ...item, event: { ...event, method: null } }, { ...item, id: newId(), event: paid, forItem: item.id }];
  });
}

type Person = { ref: string; label: string; isNew: boolean; id: string | null; newKey: string | null; advance: number };
type RunningOrder = { ref: string; person: string; item: string; total: number; paid: number; status: string; fresh: boolean };
const owed = (order: RunningOrder) => (order.status === "cancelled" ? 0 : order.total - order.paid);

/** Resolves the whole list at once, because one entry can depend on another. The answer is in the order of `items`. */
export function resolveBatch(items: StoredItem[], book: Book): Resolved[] {
  const people = new Map<string, Person>(
    book.customers.map((customer) => [customer.id, { ref: customer.id, label: label(customer), isNew: false, id: customer.id, newKey: null, advance: customer.advancePaise }]),
  );
  const orders = new Map<string, RunningOrder>(
    book.orders.map((order) => [order.id, { ref: order.id, person: order.customerId, item: order.item, total: order.totalPaise, paid: order.paidPaise, status: order.status, fresh: false }]),
  );
  const seen: { event: BookEvent; person: string | null }[] = [];
  const waitingOrders = new Set<string>();
  const answers = new Map<string, Resolved>();

  const inOrder = items.map((item, at) => ({ item, at })).toSorted((a, b) => RANK.indexOf(a.item.event.type) - RANK.indexOf(b.item.event.type) || a.at - b.at);
  for (const { item } of inOrder) answers.set(item.id, resolve(item));
  return items.map((item) => answers.get(item.id)!);

  function resolve(item: StoredItem): Resolved {
    const { picks } = item;
    let { event } = item;
    let person: Person | null = null;
    const view = (more: Partial<BatchItem> = {}): BatchItem => ({
      id: item.id, event, who: person && { label: person.label, isNew: person.isNew },
      order: null, balanceAfterPaise: null, creditPaise: 0, question: null, choices: [], ...more,
    });
    const ask = (question: BatchQuestion, options: Resolved["options"] = [], more: Partial<BatchItem> = {}): Resolved => {
      if (event.type === "order") waitingOrders.add(item.id);
      return { view: view({ ...more, question, choices: options.map(({ show }) => show) }), post: null, options };
    };

    let remember: string | null = null;
    if (NEEDS_CUSTOMER(event.type)) {
      const found = whoIsIt(item);
      if ("question" in found) return ask(found.question, found.options);
      person = found.person;
      remember = found.remember;
    }
    const name = person?.label ?? "";
    if (event.on === null) return ask({ ask: "day" });
    // Her price list can say what it is, and offer a price. It never fills in an amount without her tap.
    let listed: BatchItem["listed"] = null;
    let listedId: string | null = null;
    if (event.type === "order" && event.item) {
      const on = event.on;
      const milli = event.quantityMilli ?? 1000;
      const priced = (book.catalogue ?? []).map((one) => {
        const price = one.prices.find(({ from }) => from <= on)?.paise ?? null;
        return { ...one, paise: price === null ? null : linePrice(price, milli) };
      });
      const fitting = findListed(event.item, priced);
      const chosen = priced.find(({ id }) => id === picks.listedId) ?? (fitting.length === 1 ? fitting[0] : fitting.filter(({ paise }) => paise !== null && paise === event.amountPaise).length === 1 ? fitting.find(({ paise }) => paise === event.amountPaise) : undefined);
      if (chosen) {
        listed = { name: chosen.name, unit: chosen.unit, paise: chosen.paise };
        listedId = chosen.id;
        if (event.amountPaise === null && picks.listPrice && chosen.paise) event = { ...event, amountPaise: chosen.paise };
      }
      if (event.amountPaise === null) {
        const offers = (chosen ? [chosen] : fitting).filter((one) => one.paise !== null && one.paise > 0);
        return ask({ ask: "amount" }, offers.map((one) => ({ show: { listed: { name: one.name, paise: one.paise! } }, pick: { listedId: one.id, listPrice: true } })), { listed });
      }
    }
    if (NEEDS_AMOUNT(event.type) && event.amountPaise === null) return ask({ ask: "amount" });
    if ((event.type === "order" || (event.type === "expense" && event.category === "other")) && !event.item) return ask({ ask: "item" });
    if (event.type === "expense" && event.purpose !== "business" && !picks.business) {
      return ask({ ask: "business" }, [{ show: { business: true }, pick: { business: true } }, { show: { leaveOut: true }, pick: { drop: true } }]);
    }

    if (!picks.another && event.type !== "customer") {
      const same = (kind: string, amount: number | null, on: string, what: string | null, category: string | null) =>
        kind === event.type && (kind !== "expense" || category === event.category) && amount === event.amountPaise && on === event.on && (!what || !event.item || words(what).join() === words(event.item).join());
      const saved = book.recent.find((entry) => same(entry.kind, entry.amountPaise, entry.on, entry.item, entry.category) && entry.customerId === (person?.id ?? null) && !person?.isNew);
      const onThisList = seen.some((entry) => same(entry.event.type, entry.event.amountPaise, entry.event.on!, entry.event.item, entry.event.category) && entry.person === (person?.ref ?? null));
      if (saved || onThisList) {
        return ask({ ask: "duplicate", savedAt: saved?.at ?? null }, [{ show: { another: true }, pick: { another: true } }, { show: { leaveOut: true }, pick: { drop: true } }]);
      }
    }

    const post: Post = {
      kind: event.type, on: event.on!, amountPaise: event.amountPaise, item: event.item, customerId: person?.id ?? null,
      newCustomer: person?.isNew ? person.label : null, newKey: person?.newKey ?? null,
      aliases: person?.isNew && event.latin ? [event.latin] : [], remember,
      orderId: null, forItem: null, restAsAdvance: false, dueOn: event.dueOn, method: event.method, category: event.category,
      ...(event.type === "order" && { catalogueItemId: listedId, quantityMilli: event.quantityMilli ?? null }),
    };
    const done = (more: Partial<BatchItem> = {}, options: Resolved["options"] = []): Resolved => {
      seen.push({ event, person: person?.ref ?? null });
      return { view: view({ ...more, choices: options.map(({ show }) => show) }), post, options };
    };

    if (!person) return done();
    if (event.type === "customer") {
      return person.isNew ? done() : ask({ ask: "known_already", name }, [{ show: { leaveOut: true }, pick: { drop: true } }]);
    }
    if (event.type === "order") {
      const ref = `item:${item.id}`;
      orders.set(ref, { ref, person: person.ref, item: event.item!, total: event.amountPaise!, paid: 0, status: "open", fresh: true });
      return done({ order: event.item, balanceAfterPaise: event.amountPaise, listed });
    }

    const hers = [...orders.values()].filter((order) => order.person === person!.ref && order.status !== "cancelled");
    const putOn = (order: RunningOrder) => {
      if (order.fresh) post.forItem = order.ref.slice(5);
      else post.orderId = order.ref;
    };
    const orderOption = (order: RunningOrder) => ({ show: { order: { item: order.item, balancePaise: owed(order) } }, pick: { orderId: order.ref } });

    if (event.type === "refund") {
      const amount = event.amountPaise!;
      const chosen = picks.orderId ? hers.find((order) => order.ref === picks.orderId && !order.fresh && order.paid >= amount) : undefined;
      if (chosen) {
        putOn(chosen);
        if (amount === chosen.total) chosen.status = "cancelled";
        else chosen.total -= amount;
        chosen.paid -= amount;
        return done({ order: chosen.item, balanceAfterPaise: owed(chosen) });
      }
      if (amount <= person.advance) {
        person.advance -= amount;
        return done();
      }
      const paid = hers.filter((order) => !order.fresh && order.paid >= amount);
      if (paid.length === 0) return ask({ ask: "nothing_to_refund", name });
      return ask({ ask: "refund_from", name, availablePaise: person.advance }, paid.map((order) => ({ show: { refundOrder: { item: order.item, leftPaise: order.total - amount } }, pick: { orderId: order.ref } })));
    }

    // The order this is about. With one that fits there is an answer. With more, only a question.
    const wanted = item.forItem ? `item:${item.forItem}` : picks.orderId;
    if (item.forItem && !orders.has(wanted!)) {
      // Without the order there is nothing to put this money on, until the order itself is clear.
      if (waitingOrders.has(item.forItem)) return ask({ ask: "wait_order" });
    }
    const usable = hers.filter((order) =>
      event.type === "payment" || event.type === "use_advance" ? owed(order) > 0 : event.type === "order_done" ? order.status === "open" && !order.fresh : !order.fresh);
    let order = wanted && wanted !== "none" ? hers.find(({ ref }) => ref === wanted) : undefined;
    if (order && !usable.includes(order)) order = undefined;
    const noOrder = event.type === "payment" && (picks.orderId === "none" || (event.isAdvance && !event.item && !item.forItem));
    if (!order && !noOrder) {
      const fitting = event.item ? matching(event.item, usable) : usable;
      if (fitting.length === 1) order = fitting[0];
      else if (usable.length > 0) {
        const options: Resolved["options"] = (fitting.length ? fitting : usable).map(orderOption);
        if (event.type === "payment") options.push({ show: { noOrder: true }, pick: { orderId: "none" } });
        return ask({ ask: "which_order", name }, options);
      } else if (event.type !== "payment") return ask({ ask: "no_order", name });
    }

    if (event.type === "order_change" || event.type === "order_done" || event.type === "order_cancel") {
      putOn(order!);
      if (event.type === "order_done") {
        order!.status = "done";
        return done({ order: order!.item, balanceAfterPaise: owed(order!) });
      }
      const keep = event.type === "order_cancel" ? 0 : event.amountPaise!;
      const freed = Math.max(0, order!.paid - keep);
      person.advance += freed;
      order!.paid -= freed;
      if (event.type === "order_cancel") order!.status = "cancelled";
      else order!.total = keep;
      return done({ order: order!.item, balanceAfterPaise: owed(order!), creditPaise: freed });
    }

    if (event.type === "use_advance") {
      if (person.advance < 1) return ask({ ask: "no_advance", name });
      const most = Math.min(person.advance, owed(order!));
      const amount = picks.most || event.amountPaise === null ? most : event.amountPaise;
      if (amount > most) return ask({ ask: "advance_too_much", name, availablePaise: most }, [{ show: { useAll: most }, pick: { most: true } }]);
      putOn(order!);
      post.amountPaise = amount;
      order!.paid += amount;
      person.advance -= amount;
      return done({ order: order!.item, balanceAfterPaise: owed(order!), event: { ...event, amountPaise: amount } });
    }

    const amount = event.amountPaise!;
    if (!order) {
      // Money without an order stays visible as her advance. If it was a sale on the spot, one tap says so.
      person.advance += amount;
      const sale: Resolved["options"] = event.item && !event.isAdvance ? [{ show: { paidSale: { item: event.item, amountPaise: amount } }, pick: { sale: true } }] : [];
      return done({ creditPaise: amount }, sale);
    }
    const toOrder = Math.min(amount, owed(order));
    if (toOrder < amount && !picks.rest) {
      return ask({ ask: "too_much", name, balancePaise: owed(order) }, [{ show: { split: { item: order.item, orderPaise: toOrder, advancePaise: amount - toOrder } }, pick: { ...(order.fresh ? {} : { orderId: order.ref }), rest: true } }]);
    }
    putOn(order);
    post.restAsAdvance = toOrder < amount;
    order.paid += toOrder;
    person.advance += amount - toOrder;
    const others: Resolved["options"] = [
      ...usable.filter((other) => other !== order && !item.forItem).map(orderOption),
      ...(item.forItem ? [] : [{ show: { noOrder: true } as const, pick: { orderId: "none" } }]),
    ];
    return done({ order: order.item, balanceAfterPaise: owed(order), creditPaise: amount - toOrder }, others);
  }

  function matching(item: string, among: RunningOrder[]): RunningOrder[] {
    const ids = new Set(findOrders(item, { orders: among.map((order) => ({ id: order.ref, item: order.item, balancePaise: 1 })) }).map(({ id }) => id));
    return among.filter(({ ref }) => ids.has(ref));
  }

  function whoIsIt({ event, picks }: StoredItem): { person: Person; remember: string | null } | { question: BatchQuestion; options: Resolved["options"] } {
    const said = event.name;
    const choose = (list: { ref: string; label: string; id: string | null; newKey: string | null }[]): Resolved["options"] =>
      list.map((one) => ({ show: { customer: one.label }, pick: one.id ? { customerId: one.id } : { newKey: one.newKey! } }));
    const chosen = picks.customerId ? people.get(picks.customerId) : picks.newKey ? people.get(`new:${picks.newKey}`) : undefined;
    const matches = said ? findCustomers([said, event.latin], book.customers) : [];
    if (chosen) {
      const known = !said || !chosen.id || matches.some(({ id }) => id === chosen.id);
      return { person: chosen, remember: known ? null : said };
    }
    if (!said) return { question: { ask: "who" }, options: book.customers.length <= 6 ? choose([...people.values()]) : [] };

    const key = words(event.latin ?? said).join(" ") || words(said).join(" ") || said;
    const listed = people.get(`new:${key}`);
    const addNew = { show: { newCustomer: said }, pick: { isNew: true as const } };
    if (!picks.isNew) {
      if (matches.length === 1) return { person: people.get(matches[0]!.id)!, remember: null };
      if (matches.length > 1) return { question: { ask: "which_customer", name: said }, options: [...choose(matches.map(({ id }) => people.get(id)!)), addNew] };
      if (listed) return { person: listed, remember: null };
      const alike = [
        ...book.customers.filter((customer) => [customer.name, ...customer.aliases].some((one) => soundsAlike(one, event.latin ?? said))).map(({ id }) => people.get(id)!),
        ...[...people.values()].filter((person) => person.newKey && soundsAlike(person.newKey, event.latin ?? said)),
      ];
      if (alike.length > 0) return { question: { ask: "same_person", name: said }, options: [...choose(alike), addNew] };
      if (!["payment", "order", "customer"].includes(event.type)) return { question: { ask: "not_known", name: said }, options: [] };
    }
    if (listed) return { person: listed, remember: null };
    const person: Person = { ref: `new:${key}`, label: said, isNew: true, id: null, newKey: key, advance: 0 };
    people.set(person.ref, person);
    return { person, remember: null };
  }
}

/** Her tap on a choice. Null when there is no such choice. */
export function answerItem(items: StoredItem[], id: string, index: number, book: Book, newId: () => string): StoredItem[] | null {
  const at = items.findIndex((item) => item.id === id);
  const pick = at < 0 ? undefined : resolveBatch(items, book)[at]!.options[index]?.pick;
  if (!pick) return null;
  const item = items[at]!;
  if ("drop" in pick) return dropItem(items, id);
  if ("sale" in pick) {
    // Sold and paid on the spot: an order, and the money for it.
    const order: StoredItem = { ...item, id: newId(), event: { ...item.event, type: "order", isAdvance: false, method: null }, forItem: null, picks: { ...item.picks } };
    return items.toSpliced(at, 1, order, { ...item, forItem: order.id });
  }
  return items.with(at, { ...item, picks: { ...item.picks, ...pick } });
}

/** Money that came with an order stays when only the order is taken off. It then needs a place again. */
export function dropItem(items: StoredItem[], id: string): StoredItem[] {
  return items.filter((item) => item.id !== id).map((item) => (item.forItem === id ? { ...item, forItem: null } : item));
}

/** She changed something in the form. Answers that no longer fit are asked again. */
export function editItem(items: StoredItem[], id: string, event: BookEvent, customerId: string | null): StoredItem[] | null {
  const at = items.findIndex((item) => item.id === id);
  if (at < 0) return null;
  const before = items[at]!;
  const samePerson = before.event.name === event.name;
  const picks: Picks = customerId ? { customerId } : samePerson
    ? { ...(before.picks.customerId && { customerId: before.picks.customerId }), ...(before.picks.newKey && { newKey: before.picks.newKey }), ...(before.picks.isNew && { isNew: true }) }
    : {};
  const latin = samePerson ? before.event.latin : null;
  const keepsOrder = event.type === "payment" && before.event.type === "payment" && samePerson;
  const changed: StoredItem = { ...before, event: { ...event, latin }, picks, forItem: keepsOrder ? before.forItem : null };
  // Money that came with this order follows it to the other customer.
  return items.with(at, changed).map((item) => (item.forItem === id && !samePerson ? { ...item, event: { ...item.event, name: event.name, latin }, picks } : item));
}

/** After some entries were saved, the rest points at the real orders. */
export function afterSaving(items: StoredItem[], saved: { itemId: string; orderId: string | null; customerId: string | null }[]): StoredItem[] {
  const orderOf = new Map(saved.map((entry) => [entry.itemId, entry.orderId]));
  return items.map((item) => {
    const own = item.forItem ? orderOf.get(item.forItem) : undefined;
    const picked = item.picks.orderId?.startsWith("item:") ? orderOf.get(item.picks.orderId.slice(5)) : undefined;
    const orderId = own ?? picked;
    return orderId ? { ...item, forItem: null, picks: { ...item.picks, orderId } } : item;
  });
}

/** Said without a use for the app. Shown to her, so nothing is dropped in silence. */
export const unclearParts = (said: Said): string[] => [...new Set(said.unclear)].slice(0, 5);
