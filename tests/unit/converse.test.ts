import { describe, expect, it } from "vitest";
import { choose, contextOf, hear, readSimply, viewOf, type Draft, type Next } from "@/lib/converse";
import type { Extraction } from "@/lib/events";
import type { BookCustomer, OpenConversation } from "@/lib/ledger";

const lakshmi = (id: string, note: string, item: string): BookCustomer => ({
  id, name: "Lakshmi", note, aliases: ["ಲಕ್ಷ್ಮಿ", "लक्ष्मी", ...(id === "l2" ? ["ಜಯನಗರ"] : [])], orders: [{ id: `o-${id}`, item, balancePaise: 100_000 }], advancePaise: 0,
});
const book: BookCustomer[] = [
  lakshmi("l1", "Gandhi Nagar", "Silk blouse"),
  lakshmi("l2", "Jayanagar", "Churidar"),
  { id: "m", name: "Meena", note: null, aliases: ["मीना"], orders: [{ id: "o-m", item: "Blouse", balancePaise: 50_000 }], advancePaise: 100_000 },
  { id: "f", name: "Fatima", note: null, aliases: [], orders: [{ id: "o-f1", item: "Lehenga", balancePaise: 450_000 }, { id: "o-f2", item: "Blouse", balancePaise: 90_000 }], advancePaise: 20_000 },
  { id: "k", name: "Kavya", note: null, aliases: [], orders: [], advancePaise: 30_000 },
];
const three = [...book, lakshmi("l3", "Malleshwaram", "Saree")];

const quiet: Extraction = { intent: "answer", several_payments: false, is_advance: false, other_one: "none", customer_name: null, customer_name_latin: null, order_item: null, amount_rupees: null };
const pays = (changes: Partial<Extraction>): Extraction => ({ ...quiet, intent: "payment", ...changes });
const uses = (changes: Partial<Extraction>): Extraction => ({ ...quiet, intent: "use_advance", ...changes });
const says = (changes: Partial<Extraction>): Extraction => ({ ...quiet, ...changes });

/** What the database would hold after this step. */
function after(next: Next | null, open: OpenConversation | null = null): OpenConversation {
  if (!next) throw new Error("no such choice");
  if ("aside" in next) return open!;
  const asking = "question" in next;
  return {
    ...next.draft, id: "c", version: 1,
    question: asking ? next.question : null,
    options: asking ? next.options : [],
    card: asking ? null : ({ turnId: "t" } as OpenConversation["card"]),
  };
}
/** Runs a whole conversation and returns the last step. */
function talk(steps: (Extraction | number | string)[], records = book): Next {
  let open: OpenConversation | null = null;
  let last: Next | null = null;
  for (const step of steps) {
    if (typeof step === "number") last = choose(open!, step, records);
    else last = hear(open, typeof step === "string" ? readSimply(step, open!, records)! : step, records);
    open = after(last, open);
  }
  return last!;
}
const card = (draft: Partial<Draft>, restAsAdvance = false) => ({ draft: expect.objectContaining(draft), propose: { restAsAdvance } });
const question = (ask: string, more = {}) => ({ question: expect.objectContaining({ ask, ...more }) });

describe("two customers with the same name", () => {
  const start = pays({ customer_name: "Lakshmi", amount_rupees: "500" });

  it("asks, remembers the amount, and takes a tap or words", () => {
    const asked = talk([start]);
    expect(asked).toMatchObject(question("which_customer", { choices: ["Lakshmi, Gandhi Nagar", "Lakshmi, Jayanagar"] }));
    const jayanagar = card({ customerId: "l2", orderId: "o-l2", amountPaise: 50_000 });
    for (const answer of [1, "Jayanagar", "ಜಯನಗರ.", says({ customer_name: "Lakshmi of Jayanagar", customer_name_latin: "Lakshmi Jayanagar" })]) {
      expect(talk([start, answer])).toMatchObject(jayanagar);
    }
    expect(choose(after(asked), 2, book)).toBeNull();
  });

  it("finds the other one by elimination, and only when one is left", () => {
    const other = says({ customer_name: "Lakshmi", other_one: "customer" });
    expect(talk([start, 0, other])).toMatchObject({ restart: false, ...card({ customerId: "l2", orderId: "o-l2", amountPaise: 50_000 }) });
    expect(talk([start, 0, says({ other_one: "customer" })])).toMatchObject(card({ customerId: "l2" }));
    expect(talk([start, 0, other, other])).toMatchObject(card({ customerId: "l1" }));
    expect(talk([start, 0, other], three)).toMatchObject(question("which_customer", { choices: ["Lakshmi, Jayanagar", "Lakshmi, Malleshwaram"] }));
    // Nobody was chosen yet, so there is no "other" one.
    expect(talk([start, other])).toMatchObject(question("which_customer"));
    expect(talk([pays({ customer_name: "Meena", amount_rupees: "1" }), says({ other_one: "customer" })])).toMatchObject(question("customer"));
  });

  it("keeps an item she named until the customer is known, and asks if it does not fit", () => {
    const withItem = pays({ customer_name: "Lakshmi", amount_rupees: "500", order_item: "churidar" });
    expect(talk([withItem, 1])).toMatchObject(card({ orderId: "o-l2", item: null }));
    expect(talk([withItem, 0])).toMatchObject(question("which_order", { choices: ["Silk blouse"] }));
  });
});

describe("two unpaid orders for the same item", () => {
  it("are told apart by their balance, and each button means its own order", () => {
    const twice = book.map((c) => (c.id === "m" ? { ...c, orders: [...c.orders, { id: "o-m2", item: "Blouse", balancePaise: 20_000 }] } : c));
    const start = pays({ customer_name: "Meena", order_item: "blouse", amount_rupees: "100" });
    expect(viewOf(after(talk([start], twice)))).toMatchObject({ choices: [{ order: { item: "Blouse", balancePaise: 50_000 } }, { order: { item: "Blouse", balancePaise: 20_000 } }] });
    expect(talk([start, 1], twice)).toMatchObject(card({ orderId: "o-m2", amountPaise: 10_000 }));
    expect(talk([start, "blouse"], twice)).toMatchObject(question("which_order"));
  });
});

describe("clarifying over several messages", () => {
  it("fills each gap with its own answer: who, which order, how much", () => {
    expect(talk([pays({})])).toMatchObject(question("customer"));
    expect(talk([pays({}), "Fatima"])).toMatchObject(question("which_order", { choices: ["Lehenga", "Blouse"] }));
    expect(talk([pays({}), "Fatima", "blouse"])).toMatchObject(question("amount"));
    expect(talk([pays({}), "Fatima", "blouse", "1,200"])).toMatchObject(question("too_much", { balancePaise: 90_000 }));
    expect(talk([pays({}), "Fatima", "blouse", "1,200", "900 rupees"])).toMatchObject(card({ customerId: "f", orderId: "o-f2", amountPaise: 90_000 }));
  });

  it("does not let a repeated sentence or an unrelated one lose anything", () => {
    const start = pays({ customer_name: "Lakshmi", amount_rupees: "500" });
    expect(talk([start, pays({ amount_rupees: "600" })])).toMatchObject({ draft: { amountPaise: 60_000 }, ...question("which_customer") });
    expect(talk([start, says({ intent: "other" })])).toEqual({ aside: { ask: "unsupported" } });
    expect(talk([start, says({ intent: "other" }), 1])).toMatchObject(card({ customerId: "l2", amountPaise: 50_000 }));
    expect(talk([start, says({})])).toEqual({ aside: null });
  });

  it("an answer without a question is not guessed at", () => {
    expect(hear(null, says({ customer_name: "Meena", amount_rupees: "200" }), book)).toEqual({ aside: { ask: "unsupported" } });
  });

  it("starts over when she names a payment by someone else", () => {
    const start = pays({ customer_name: "Lakshmi", amount_rupees: "500" });
    expect(talk([start, pays({ customer_name: "Meena" })])).toMatchObject({ restart: true, draft: { customerId: "m", amountPaise: null }, ...question("amount") });
    expect(talk([start, 0, pays({ customer_name: "Meena", amount_rupees: "200" })])).toMatchObject({ restart: true, ...card({ customerId: "m", amountPaise: 20_000 }) });
    expect(talk([start, 0, pays({ customer_name: "Radha", amount_rupees: "9" })])).toMatchObject({ restart: true, ...question("unknown_customer", { name: "Radha" }) });
    // The same person again is a correction, not a new subject.
    expect(talk([start, 0, pays({ customer_name: "Lakshmi", amount_rupees: "300" })])).toMatchObject({ restart: false, ...card({ customerId: "l1", amountPaise: 30_000 }) });
  });
});

describe("correcting a card", () => {
  const start = pays({ customer_name: "Meena", amount_rupees: "500" });

  it("changes only what she corrects", () => {
    expect(talk([start, "300"])).toMatchObject(card({ customerId: "m", orderId: "o-m", amountPaise: 30_000 }));
    expect(talk([start, says({ amount_rupees: "300" })])).toMatchObject(card({ customerId: "m", amountPaise: 30_000 }));
    expect(talk([start, "Fatima"])).toMatchObject({ draft: { customerId: "f", orderId: null, amountPaise: 50_000 }, ...question("which_order") });
    const fatima = pays({ customer_name: "Fatima", order_item: "lehenga", amount_rupees: "500" });
    expect(talk([fatima, "blouse"])).toMatchObject(card({ orderId: "o-f2", amountPaise: 50_000 }));
    expect(talk([fatima, says({ other_one: "order" })])).toMatchObject(card({ orderId: "o-f2" }));
    expect(talk([start, says({ other_one: "order" })])).toMatchObject(question("which_order", { choices: ["Blouse"] }));
  });

  it("saying yes does not confirm", () => {
    expect(talk([start, says({})])).toEqual({ aside: { ask: "tap_confirm" } });
  });

  it("asks again when the order she chose was paid in the meantime", () => {
    const open = after(talk([pays({ customer_name: "Fatima", order_item: "blouse", amount_rupees: "100" })]));
    const paid = book.map((c) => (c.id === "f" ? { ...c, orders: c.orders.slice(0, 1) } : c));
    expect(hear(open, says({ amount_rupees: "200" }), paid)).toMatchObject(question("which_order", { choices: ["Lehenga"] }));
  });
});

describe("advances", () => {
  it("without an item belongs to no order, even if one is unpaid", () => {
    expect(talk([pays({ customer_name: "Meena", amount_rupees: "1000", is_advance: true })])).toMatchObject(card({ customerId: "m", orderId: null, asAdvance: true, amountPaise: 100_000 }));
    expect(talk([pays({ customer_name: "Lakshmi", is_advance: true }), 0, "200"])).toMatchObject(card({ customerId: "l1", orderId: null, asAdvance: true }));
    expect(talk([pays({ customer_name: "Meena", amount_rupees: "300" }), says({ is_advance: true })])).toMatchObject(card({ orderId: null, amountPaise: 30_000 }));
  });

  it("for a named item goes to that order", () => {
    expect(talk([pays({ customer_name: "Meena", amount_rupees: "300", is_advance: true, order_item: "blouse" })])).toMatchObject(card({ orderId: "o-m" }));
    const unknown = [pays({ customer_name: "Meena", amount_rupees: "300", is_advance: true, order_item: "saree" })];
    expect(talk(unknown)).toMatchObject(question("which_order", { choices: ["Blouse"] }));
    expect(talk([...unknown, 0])).toMatchObject(card({ orderId: "o-m" }));
    expect(talk([...unknown, 1])).toMatchObject(card({ orderId: null, asAdvance: true }));
  });

  it("offers to keep what is above the balance, and does not do it alone", () => {
    const start = pays({ customer_name: "Meena", amount_rupees: "700" });
    const asked = talk([start]);
    expect(asked).toMatchObject(question("too_much", { balancePaise: 50_000 }));
    expect(viewOf(after(asked))).toMatchObject({ choices: [{ split: { item: "Blouse", orderPaise: 50_000, advancePaise: 20_000 } }] });
    expect(talk([start, 0])).toMatchObject(card({ orderId: "o-m", amountPaise: 70_000 }, true));
    expect(talk([start, "500"])).toMatchObject(card({ amountPaise: 50_000 }));
    // The permission was for that amount only.
    expect(talk([start, 0, "800"])).toMatchObject(question("too_much"));
  });

  it("offers an advance when nothing is owed", () => {
    expect(talk([pays({ customer_name: "Kavya", amount_rupees: "300" }), 0])).toMatchObject(card({ customerId: "k", orderId: null, amountPaise: 30_000 }));
  });

  it("a normal payment never turns into the use of an advance", () => {
    expect(talk([pays({ customer_name: "Meena", amount_rupees: "200" })])).toMatchObject(card({ kind: "payment", orderId: "o-m" }));
  });

  it("uses as much as fits when she names no amount, or the part she names", () => {
    expect(talk([uses({ customer_name: "Meena" })])).toMatchObject(card({ kind: "use_advance", orderId: "o-m", amountPaise: null }));
    expect(talk([uses({ customer_name: "Meena", amount_rupees: "300" })])).toMatchObject(card({ kind: "use_advance", amountPaise: 30_000 }));
    expect(talk([uses({ customer_name: "Meena" }), "300"])).toMatchObject(card({ kind: "use_advance", amountPaise: 30_000 }));
  });

  it("refuses more than the advance and more than the balance", () => {
    expect(talk([uses({ customer_name: "Meena", amount_rupees: "501" })])).toMatchObject(question("advance_too_much", { availablePaise: 50_000 }));
    expect(talk([uses({ customer_name: "Fatima", order_item: "blouse", amount_rupees: "201" })])).toMatchObject(question("advance_too_much", { availablePaise: 20_000 }));
    expect(talk([uses({ customer_name: "Meena", amount_rupees: "501" }), 0])).toMatchObject(card({ kind: "use_advance", amountPaise: null }));
    expect(talk([uses({ customer_name: "Meena", amount_rupees: "0" })])).toMatchObject(question("advance_too_much"));
  });

  it("asks whose, which order, or says that there is none", () => {
    expect(talk([uses({})])).toMatchObject(question("whose_advance"));
    expect(talk([uses({ customer_name: "Lakshmi" }), 0])).toMatchObject(question("no_advance"));
    expect(talk([uses({ customer_name: "Lakshmi" }), 0, "Meena"])).toMatchObject(card({ kind: "use_advance", customerId: "m" }));
    expect(talk([uses({ customer_name: "Kavya" })])).toMatchObject(question("no_order_for_advance"));
    expect(talk([uses({ customer_name: "Fatima" })])).toMatchObject(question("which_order"));
  });

  it("“use her advance” after a payment keeps the person and drops the amount", () => {
    expect(talk([pays({ customer_name: "Meena", amount_rupees: "200" }), uses({})])).toMatchObject({ restart: true, ...card({ kind: "use_advance", customerId: "m", amountPaise: null }) });
  });
});

describe("reading simple answers without the AI", () => {
  const asking = (ask: string, more: Partial<OpenConversation> = {}) => ({ ...after(talk([pays({ customer_name: "Fatima" })])), question: { ask } as OpenConversation["question"], ...more });

  it.each([["300", "300"], ["₹ 1,200", "1200"], ["1,20,000", "120000"], ["Rs. 99.50", "99.50"], ["500 रुपये।", "500"], ["೫೦೦", null], ["500 ರೂಪಾಯಿ.", "500"], ["1,2", null], ["-300", null], ["300 or 400", null], ["five hundred", null]])(
    "%s",
    (text, amount) => expect(readSimply(text, asking("amount"), book)?.amount_rupees ?? null).toBe(amount),
  );

  it("takes an answer only for the question that was asked", () => {
    expect(readSimply("300", asking("which_order"), book)).toBeNull();
    expect(readSimply("Meena", asking("amount"), book)).toBeNull();
    expect(readSimply("मीना", asking("customer"), book)).toMatchObject({ intent: "answer", customer_name: "मीना" });
    expect(readSimply("No, Meena", asking("customer"), book)).toBeNull();
    expect(readSimply("lehenga", asking("which_order"), book)).toMatchObject({ order_item: "lehenga" });
  });

  it("tells the AI only the kind of question", () => {
    expect(contextOf(null)).toBe("nothing");
    for (const [ask, kind] of [["which_customer", "customer"], ["no_advance", "customer"], ["which_order", "order"], ["too_much", "amount"], ["change", "change"]] as const) {
      expect(contextOf(asking(ask))).toBe(kind);
    }
    expect(contextOf(after(talk([pays({ customer_name: "Meena", amount_rupees: "1" })])))).toBe("change");
  });
});
