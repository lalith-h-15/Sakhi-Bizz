import type { Extraction } from "./events";
import type { Context } from "./gemini";
import type { BookCustomer, OpenConversation, Option } from "./ledger";
import { rupeesToPaise } from "./money";
import { findCustomers, findOrders, label, words } from "./resolve";
import type { Open, Question } from "./turn-types";

// Decides the next step of a conversation from what is known, what she said and her own records.
// It only decides. The database checks every id and amount again, and only Confirm saves money.

/** What is known so far. */
export type Draft = {
  kind: "payment" | "use_advance";
  customerId: string | null;
  orderId: string | null;
  /** The item as she said it, until it is matched to an order. */
  item: string | null;
  amountPaise: number | null;
  /** She called it an advance. Without an item, it then belongs to no order. */
  asAdvance: boolean;
};

export type Next =
  /** Changes nothing. Null repeats the question that is open. */
  | { aside: Question | null }
  | { draft: Draft; restart: boolean; question: Question; options: Option[] }
  | { draft: Draft; restart: boolean; propose: { restAsAdvance: boolean } };

type Settled = { draft: Draft } & ({ question: Question; options: Option[] } | { propose: { restAsAdvance: boolean } });

const EMPTY: Draft = { kind: "payment", customerId: null, orderId: null, item: null, amountPaise: null, asAdvance: false };

function draftOf({ kind, customerId, orderId, item, amountPaise, asAdvance }: OpenConversation): Draft {
  return { kind, customerId, orderId, item, amountPaise, asAdvance };
}

/** The customers she was just asked to choose from. */
function offeredCustomers(open: OpenConversation | null, book: BookCustomer[]): BookCustomer[] {
  const ids = new Set(open?.options.map((option) => ("customerId" in option.pick ? option.pick.customerId : null)));
  return book.filter((customer) => ids.has(customer.id));
}

/** With one match there is an answer. With more, only a question. */
function whichCustomer(draft: Draft, name: string, people: BookCustomer[]): Settled {
  return {
    draft: { ...draft, customerId: null, orderId: null },
    question: { ask: "which_customer", name, choices: people.map(label) },
    options: people.map((person) => ({ show: { label: label(person) }, pick: { customerId: person.id } })),
  };
}

/** Finds the first thing that is missing or does not fit, or says that a card can be shown. */
function settle(given: Draft, book: BookCustomer[], how: { restAsAdvance?: boolean; notOrder?: string | null; badAmount?: boolean } = {}): Settled {
  let draft = given;
  const using = draft.kind === "use_advance";
  const ask = (question: Question, options: Option[] = []): Settled => ({ draft, question, options });

  const customer = book.find((person) => person.id === draft.customerId);
  if (!customer) {
    draft = { ...draft, customerId: null, orderId: null };
    return ask({ ask: using ? "whose_advance" : "customer" });
  }
  const name = label(customer);

  if (!using && draft.asAdvance && !draft.item && !draft.orderId) {
    return draft.amountPaise === null ? ask({ ask: "amount", name }) : { draft, propose: { restAsAdvance: false } };
  }
  if (using && customer.advancePaise === 0) return ask({ ask: "no_advance", name });
  if (customer.orders.length === 0) {
    draft = { ...draft, orderId: null };
    return using ? ask({ ask: "no_order_for_advance", name }) : ask({ ask: "nothing_owed", name }, [{ show: { asAdvance: true }, pick: { asAdvance: true } }]);
  }

  let order = customer.orders.find(({ id }) => id === draft.orderId);
  if (!order) {
    const others = customer.orders.filter(({ id }) => id !== how.notOrder);
    const fitting = draft.item ? findOrders(draft.item, { ...customer, orders: others }) : others;
    // With no item named, her only unpaid order is not a guess. But if the order she
    // had chosen is gone, because it was paid, taking another one would be.
    if (fitting.length !== 1 || draft.orderId) {
      const choices = fitting.length ? fitting : customer.orders;
      draft = { ...draft, orderId: null };
      const options: Option[] = choices.map(({ id, item, balancePaise }) => ({ show: { order: { item, balancePaise } }, pick: { orderId: id } }));
      if (draft.asAdvance && !using) options.push({ show: { asAdvance: true }, pick: { asAdvance: true } });
      return ask({ ask: "which_order", name, choices: choices.map(({ item }) => item) }, options);
    }
    order = fitting[0]!;
  }
  draft = { ...draft, orderId: order.id, item: null, asAdvance: false };

  if (using) {
    const most = Math.min(customer.advancePaise, order.balancePaise);
    if (how.badAmount || (draft.amountPaise !== null && draft.amountPaise > most)) {
      return ask({ ask: "advance_too_much", name, availablePaise: most }, [{ show: { useAdvancePaise: most }, pick: { mostPossible: true } }]);
    }
    // No amount means as much as fits. The card shows how much that is.
    return { draft, propose: { restAsAdvance: false } };
  }
  if (draft.amountPaise === null) return ask({ ask: "amount", name });
  if (draft.amountPaise > order.balancePaise && !how.restAsAdvance) {
    const split = { item: order.item, orderPaise: order.balancePaise, advancePaise: draft.amountPaise - order.balancePaise };
    return ask({ ask: "too_much", name, balancePaise: order.balancePaise }, [{ show: { split }, pick: { restAsAdvance: true } }]);
  }
  return { draft, propose: { restAsAdvance: how.restAsAdvance ?? false } };
}

/** The next step after something she said or typed. */
export function hear(open: OpenConversation | null, heard: Extraction, book: BookCustomer[]): Next {
  if (heard.several_payments) return { aside: { ask: "one_payment" } };
  if (heard.intent === "other" || (heard.intent === "answer" && !open)) return { aside: { ask: "unsupported" } };

  const said = heard.customer_name ?? heard.customer_name_latin;
  const named = words(said).length > 0;
  const item = words(heard.order_item).length > 0 ? heard.order_item : null;
  const nothingNew = !named && !item && heard.amount_rupees === null && !heard.is_advance && heard.other_one === "none";
  // "Yes" confirms nothing. Only a tap does.
  if (open && heard.intent === "answer" && nothingNew) return { aside: open.question ? null : { ask: "tap_confirm" } };

  const offered = offeredCustomers(open, book);
  const matches = named ? findCustomers([heard.customer_name, heard.customer_name_latin], book) : [];
  const fits = (people: BookCustomer[]) => matches.some((match) => people.some(({ id }) => id === match.id));

  // A full sentence about someone else, or about something else, is a new subject.
  let restart = false;
  if (open && heard.intent !== "answer") {
    const known = open.customerId ? book.filter(({ id }) => id === open.customerId) : offered;
    const someoneElse = named && heard.other_one !== "customer" && known.length > 0 && !fits(known);
    restart = someoneElse || heard.intent !== open.kind;
  }
  let draft = open ? draftOf(open) : EMPTY;
  // "Use her advance": the person carries over, the rest does not.
  if (restart) draft = { ...EMPTY, customerId: named ? null : draft.customerId };
  if (heard.intent !== "answer") draft = { ...draft, kind: heard.intent === "use_advance" ? "use_advance" : "payment" };

  const before = book.find(({ id }) => id === draft.customerId) ?? null;
  const amountSaid = heard.amount_rupees !== null;
  if (amountSaid) draft = { ...draft, amountPaise: rupeesToPaise(heard.amount_rupees!) };
  if (item) draft = { ...draft, item, orderId: null, asAdvance: heard.is_advance };
  else if (heard.is_advance) draft = { ...draft, item: null, orderId: null, asAdvance: true };

  const done = (settled: Settled): Next => ({ ...settled, restart });

  let people: BookCustomer[] | null = null;
  if (heard.other_one === "customer") {
    const sameName = before && words(before.name).join(" ");
    const group = named ? matches : before ? book.filter(({ name }) => words(name).join(" ") === sameName) : offered;
    people = group.filter(({ id }) => id !== before?.id);
  } else if (named) {
    const keep = matches.filter(({ id }) => id === before?.id);
    const amongOffered = matches.filter((match) => offered.some(({ id }) => id === match.id));
    people = keep.length ? keep : !restart && amongOffered.length ? amongOffered : matches;
  } else if (!before && offered.length > 0 && !restart) {
    people = offered; // Still the same question.
  }

  if (people) {
    const name = named ? said! : (before?.name ?? (open?.question && "name" in open.question ? open.question.name : ""));
    // Another customer has other orders, unless she named the item just now.
    if (before && !people.some(({ id }) => id === before.id)) draft = { ...draft, customerId: null, orderId: null, item };
    if (people.length > 1) return done(whichCustomer(draft, name, people));
    if (people.length === 0) {
      return done({ draft: { ...draft, customerId: null }, question: named ? { ask: "unknown_customer", name } : { ask: draft.kind === "use_advance" ? "whose_advance" : "customer" }, options: [] });
    }
    draft = { ...draft, customerId: people[0]!.id };
  }

  let notOrder: string | null = null;
  if (heard.other_one === "order" && draft.orderId) {
    notOrder = draft.orderId;
    draft = { ...draft, orderId: null };
  }
  return done(settle(draft, book, { notOrder, badAmount: amountSaid && draft.amountPaise === null }));
}

/** The next step after a tap on a choice. Null when there is no such choice. */
export function choose(open: OpenConversation, index: number, book: BookCustomer[]): Next | null {
  const pick = open.options[index]?.pick;
  if (!pick) return null;
  let draft = draftOf(open);
  if ("customerId" in pick) draft = { ...draft, customerId: pick.customerId, orderId: null };
  if ("orderId" in pick) draft = { ...draft, orderId: pick.orderId, item: null, asAdvance: false };
  if ("asAdvance" in pick) draft = { ...draft, orderId: null, item: null, asAdvance: true };
  if ("mostPossible" in pick) draft = { ...draft, amountPaise: null };
  return { ...settle(draft, book, { restAsAdvance: "restAsAdvance" in pick }), restart: false };
}

const BARE_AMOUNT = /^(?:₹|rs\.?|inr)?\s*(\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+|\d{1,8})(\.\d{1,2})?\s*(?:\/-)?\s*(?:rupees?|rs|रुपये|रुपए|रुपया|रु|ರೂಪಾಯಿ|ರೂ)?\s*[.।]?$/iu;

const AMOUNT_ASKS: ReadonlySet<Question["ask"]> = new Set(["amount", "too_much", "advance_too_much", "change"]);
const CUSTOMER_ASKS: ReadonlySet<Question["ask"]> = new Set([
  "customer", "unknown_customer", "which_customer", "nothing_owed", "whose_advance", "no_advance", "no_order_for_advance", "change",
]);
const ORDER_ASKS: ReadonlySet<Question["ask"]> = new Set(["which_order", "change"]);

/** What was asked last. A card counts as asking what to change. */
const asked = (open: OpenConversation): Question["ask"] => open.question?.ask ?? "change";

/** Reads an answer that is nothing but an amount, a known name or a known item. Anything else goes to the AI. */
export function readSimply(text: string, open: OpenConversation, book: BookCustomer[]): Extraction | null {
  const answer: Extraction = {
    intent: "answer", several_payments: false, is_advance: false, other_one: "none",
    customer_name: null, customer_name_latin: null, order_item: null, amount_rupees: null,
  };
  const ask = asked(open);
  const amount = BARE_AMOUNT.exec(text.trim());
  if (amount) return AMOUNT_ASKS.has(ask) ? { ...answer, amount_rupees: amount[1]!.replaceAll(",", "") + (amount[2] ?? "") } : null;
  if (text.length > 80) return null;
  if (CUSTOMER_ASKS.has(ask) && findCustomers([text], book).length > 0) return { ...answer, customer_name: text };
  const customer = book.find(({ id }) => id === open.customerId);
  if (ORDER_ASKS.has(ask) && customer && findOrders(text, customer).length > 0) return { ...answer, order_item: text };
  return null;
}

/** The kind of question that is open. This is all the AI learns about the conversation. */
export function contextOf(open: OpenConversation | null): Context {
  if (!open) return "nothing";
  const ask = asked(open);
  if (ask === "change") return "change";
  if (ORDER_ASKS.has(ask)) return "order";
  return AMOUNT_ASKS.has(ask) ? "amount" : "customer";
}

/** What the screen may see. The record ids behind the choices stay on the server. */
export function viewOf(open: OpenConversation | null): Open | null {
  if (open?.card) return { card: open.card };
  if (!open?.question) return null;
  return { question: open.question, choices: open.options.map(({ show }) => show), step: { id: open.id, version: open.version } };
}
