import { describe, expect, it } from "vitest";
import { answerItem, dropItem, editItem, readEvents, resolveBatch, type Book, type StoredItem } from "@/lib/batch";
import type { SaidEvent } from "@/lib/events";
import { findCustomers, soundsAlike } from "@/lib/resolve";

const TODAY = "2026-12-28";
let next = 0;
const newId = () => `00000000-0000-4000-8000-${String(++next).padStart(12, "0")}`;
const heard = (type: SaidEvent["type"], more: Partial<SaidEvent> = {}): SaidEvent => ({
  type, customer_name: null, customer_name_latin: null, item: null, amount_rupees: null, advance_rupees: null, is_advance: false,
  day_said: null, due_said: null, category: null, purpose: "business", method: null, ...more,
});
const book: Book = {
  today: TODAY, recent: [],
  customers: [
    { id: "meena", name: "Meena", note: null, aliases: ["ಮೀನಾ"], advancePaise: 20_000 },
    { id: "lj", name: "Lakshmi", note: "Jayanagar", aliases: [], advancePaise: 0 },
    { id: "lh", name: "Lakshmi", note: "Hebbal", aliases: [], advancePaise: 0 },
  ],
  orders: [
    { id: "b", customerId: "meena", item: "blouse", totalPaise: 80_000, paidPaise: 30_000, balancePaise: 50_000, status: "open" },
    { id: "s", customerId: "meena", item: "saree", totalPaise: 90_000, paidPaise: 0, balancePaise: 90_000, status: "open" },
  ],
};
const items = (...events: SaidEvent[]) => readEvents(events, "words", "voice", TODAY, newId);
const views = (list: StoredItem[], from: Book = book) => resolveBatch(list, from).map(({ view }) => view);
const question = (...events: SaidEvent[]) => views(items(...events)).map((view) => view.question);

describe("the review list", () => {
  it("asks which person, which order and how much instead of guessing", () => {
    expect(question(heard("payment", { customer_name: "Lakshmi", amount_rupees: "500" }))).toEqual([{ ask: "which_customer", name: "Lakshmi" }]);
    expect(question(heard("payment", { customer_name: "Meena", amount_rupees: "500" }))).toEqual([{ ask: "which_order", name: "Meena" }]);
    expect(question(heard("payment", { customer_name: "Meena", item: "blouse" }))).toEqual([{ ask: "amount" }]);
    expect(question(heard("payment", { amount_rupees: "500" }))).toEqual([{ ask: "who" }]);
    expect(question(heard("order", { customer_name: "Meena", amount_rupees: "500" }))).toEqual([{ ask: "item" }]);
    expect(question(heard("payment", { customer_name: "Zoya", amount_rupees: "5", day_said: "tomorrow" }))).toEqual([{ ask: "day" }]);
    expect(question(heard("expense", { amount_rupees: "90", category: "transport", purpose: "personal" }))).toEqual([{ ask: "business" }]);
    expect(question(heard("refund", { customer_name: "Meena", amount_rupees: "5000" }))).toEqual([{ ask: "nothing_to_refund", name: "Meena" }]);
    expect(question(heard("order_cancel", { customer_name: "Zoya" }))).toEqual([{ ask: "not_known", name: "Zoya" }]);
  });

  it("has nothing to save while a question is open", () => {
    const [resolved] = resolveBatch(items(heard("payment", { customer_name: "Lakshmi", amount_rupees: "500" })), book);
    expect(resolved!.post).toBeNull();
    expect(resolved!.view.choices).toEqual([{ customer: "Lakshmi, Jayanagar" }, { customer: "Lakshmi, Hebbal" }, { newCustomer: "Lakshmi" }]);
  });

  it("adds up payments for one order in the order she said them", () => {
    const pay = (rupees: string) => heard("payment", { customer_name: "ಮೀನಾ", item: "blouse", amount_rupees: rupees });
    expect(views(items(pay("200"), pay("300"))).map((view) => view.balanceAfterPaise)).toEqual([30_000, 0]);
    // The third is more than what is left.
    expect(question(pay("200"), pay("250"), pay("100"))[2]).toEqual({ ask: "too_much", name: "Meena", balancePaise: 5_000 });
  });

  it("does not take the same thing twice without asking", () => {
    const pay = heard("payment", { customer_name: "Meena", item: "blouse", amount_rupees: "100" });
    expect(question(pay, pay)).toEqual([null, { ask: "duplicate", savedAt: null }]);
    const recent = [{ kind: "payment", customerId: "meena", amountPaise: 10_000, on: TODAY, item: null, category: null, at: "2026-12-28T05:00:00Z" }];
    expect(views(items(pay), { ...book, recent })[0]!.question).toEqual({ ask: "duplicate", savedAt: "2026-12-28T05:00:00Z" });
    // Bus 50 and rent 50 are two things.
    expect(question(heard("expense", { category: "transport", amount_rupees: "50" }), heard("expense", { category: "rent", amount_rupees: "50" }))).toEqual([null, null]);
  });

  it("makes one new customer for everything about her", () => {
    const resolved = resolveBatch(items(
      heard("order", { customer_name: "ज़ोया", customer_name_latin: "Zoya", item: "blouse", amount_rupees: "700", advance_rupees: "200", due_said: "in 3 days" }),
      heard("payment", { customer_name: "Zoya", amount_rupees: "100" }),
    ), book);
    expect(new Set(resolved.map(({ post }) => post!.newKey)).size).toBe(1);
    expect(resolved.map(({ view }) => view.balanceAfterPaise)).toEqual([70_000, 50_000, 40_000]);
    expect(resolved[0]!.post).toMatchObject({ dueOn: "2026-12-31", aliases: ["Zoya"], customerId: null });
  });

  it("turns a sale on the spot into an order and its money", () => {
    const list = items(heard("payment", { customer_name: "Zoya", item: "bag", amount_rupees: "150" }));
    expect(views(list)[0]).toMatchObject({ creditPaise: 15_000, choices: [{ paidSale: { item: "bag", amountPaise: 15_000 } }] });
    const sold = answerItem(list, list[0]!.id, 0, book, newId)!;
    expect(views(sold).map((view) => [view.event.type, view.balanceAfterPaise])).toEqual([["order", 15_000], ["payment", 0]]);
  });

  it("keeps the money when only its order is left out, and follows a corrected name", () => {
    const list = items(heard("order", { customer_name: "Zoya", item: "blouse", amount_rupees: "700", advance_rupees: "200" }));
    expect(views(dropItem(list, list[0]!.id))).toMatchObject([{ question: null, creditPaise: 20_000 }]);
    const renamed = editItem(list, list[0]!.id, { ...list[0]!.event, name: "Ruksana" }, null)!;
    expect(views(renamed).map((view) => view.who?.label)).toEqual(["Ruksana", "Ruksana"]);
  });

  it("offers no choice that was not there", () => {
    const list = items(heard("payment", { customer_name: "Lakshmi", amount_rupees: "500" }));
    expect(answerItem(list, list[0]!.id, 7, book, newId)).toBeNull();
    expect(answerItem(list, "unknown", 0, book, newId)).toBeNull();
  });
});

describe("names that sound alike", () => {
  it.each([["Lakshmi", "Laxmi"], ["Fatima", "Fathima"], ["Geetha", "Gita"], ["Savitri", "Savithri"]])("%s and %s may be the same", (a, b) => {
    expect(soundsAlike(a, b)).toBe(true);
    // It is only a question. The two are never taken as one.
    expect(findCustomers([a], [{ name: b, note: null, aliases: [] }])).toEqual([]);
  });
  it.each([["Meena", "Reena"], ["Asha", "Usha"], ["Lakshmi", "Fatima"], ["ಮೀನಾ", "ರೀನಾ"], ["", "Meena"]])("%s and %s are not", (a, b) => expect(soundsAlike(a, b)).toBe(false));
});
