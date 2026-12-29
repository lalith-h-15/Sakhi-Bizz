// What a movement of money could be. Every rule here only suggests: nothing is saved by it.
import { describe, expect, it } from "vitest";
import { suggest, type MatchContext, type MatchRow } from "@/lib/matching";
import { fromForm, fromSuggestion, type RowForm } from "@/lib/row-choice";

const row: MatchRow = { on: "2026-12-10", direction: "in", amountPaise: 9_000, reference: "412345678901", counterparty: "SHAKER", description: "UPI/CR/412345678901/SHAKER/YESB" };
const nothing: MatchContext = { entries: [], orders: [], customers: [], catalogue: [], rejected: [] };
const customer = (id: string, name: string, note: string | null = null) => ({ id, name, note, aliases: [], advancePaise: 0 });
const listed = (id: string, name: string, pricePaise: number | null) => ({ id, name, otherNames: null, unit: "piece" as const, pricePaise });
const order = (id: string, customerId: string, item: string, total: number, paid = 0, on = "2026-12-08") => ({ id, customerId, item, totalPaise: total, paidPaise: paid, balancePaise: total - paid, on });
const entry = (turnId: string, more: object = {}) => ({ turnId, kind: "payment" as const, on: "2026-12-10", amountPaise: 9_000, customerId: null, item: null, method: "upi" as const, ...more });
const find = (context: Partial<MatchContext>, more: Partial<MatchRow> = {}) => suggest({ ...row, ...more }, { ...nothing, ...context });
const shown = (list: ReturnType<typeof suggest>) => list.map(({ key, strength }) => [key, strength]);

describe("₹90 from Shaker (FIN-1, FIN-17, FIN-18)", () => {
  it("stays without a suggestion when nothing fits", () => {
    expect(find({})).toEqual([]);
    expect(find({ customers: [customer("m", "Meena")], catalogue: [listed("a", "Saree fall", 12_000)], orders: [order("o", "m", "blouse", 80_000)] })).toEqual([]);
  });

  it("the exact price of one service alone is only a hint, and says so", () => {
    const [only, ...more] = find({ catalogue: [listed("a", "Zip repair", 9_000)] });
    expect(more).toEqual([]);
    expect(only).toMatchObject({ key: "sale:a", what: "sale", customer: null, strength: "weak", reasons: ["list_price"], doubts: ["only_amount"] });
  });

  it("FIN-2 two services at the same price are both shown, and neither is preferred", () => {
    const list = find({ catalogue: [listed("a", "Zip repair", 9_000), listed("b", "Hemming", 9_000)] });
    expect(shown(list)).toEqual([["sale:a", "weak"], ["sale:b", "weak"]]);
    expect(list.every(({ doubts }) => doubts.includes("several_fit"))).toBe(true);
  });

  it("FIN-13 a price that was listed only later is still offered, and says so", () => {
    expect(find({ catalogue: [{ ...listed("a", "Zip repair", 9_000), pricedLater: true }] })[0]).toMatchObject({ key: "sale:a", strength: "weak", doubts: ["price_later", "only_amount"] });
  });

  it("FIN-3 a similar amount is no match", () => {
    for (const amountPaise of [8_999, 9_001, 9_100, 900]) expect(find({ catalogue: [listed("a", "Zip repair", 9_000)] }, { amountPaise })).toEqual([]);
  });

  it("name, amount and day together are a good fit, with the reasons named", () => {
    const [best] = find({ customers: [customer("s", "Shaker")], orders: [order("o", "s", "blouse", 9_000)] });
    expect(best).toMatchObject({ key: "order:o", strength: "likely", balancePaise: 9_000, restPaise: 0, reasons: ["whole_balance", "same_name", "near_day"], doubts: [] });
  });
});

it("FIN-4 days far apart are a doubt, and never a likely match", () => {
  const near = find({ customers: [customer("s", "Shaker")], entries: [entry("t", { customerId: "s" })] })[0]!;
  const far = find({ customers: [customer("s", "Shaker")], entries: [entry("t", { customerId: "s", on: "2026-11-01" })] })[0]!;
  expect([near.strength, far.strength, far.doubts]).toEqual(["likely", "possible", ["far_day"]]);
});

it("FIN-5 money that went out is never compared with an unpaid order or a price", () => {
  const context = { customers: [customer("s", "Shaker")], orders: [order("o", "s", "blouse", 9_000)], catalogue: [listed("a", "Zip repair", 9_000)] };
  expect(find(context, { direction: "out" })).toEqual([]);
  expect(find({ ...context, orders: [order("o", "s", "blouse", 9_000, 9_000)] }, { direction: "out" })).toMatchObject([{ key: "refund:o", what: "refund_order" }]);
});

it("FIN-6 part of an order fits only with a name, never by amount alone", () => {
  const orders = [order("o", "s", "blouse", 80_000)];
  expect(find({ customers: [customer("s", "Shaker")], orders })[0]).toMatchObject({ key: "order:o", reasons: ["part_of_balance", "same_name", "near_day"], restPaise: 0 });
  expect(find({ customers: [customer("s", "Lakshmi")], orders })).toEqual([]);
});

it("FIN-7 a known customer without an order can have paid ahead", () => {
  expect(shown(find({ customers: [customer("s", "Shaker")] }))).toEqual([["advance:s", "possible"]]);
});

it("another name in the statement speaks against an entry, and cash even more", () => {
  const context = { customers: [customer("l", "Lakshmi")], entries: [entry("t", { customerId: "l" })] };
  expect(find(context)[0]).toMatchObject({ strength: "weak", doubts: ["other_name"] });
  expect(find({ customers: [customer("s", "Shaker")], entries: [entry("t", { customerId: "s", method: "cash" })] })[0]).toMatchObject({ strength: "possible", doubts: ["said_cash"] });
});

it("FIN-23 two that fit equally well are both possible, and she is asked to look", () => {
  const list = find({ customers: [customer("s", "Shaker")], entries: [entry("t1", { customerId: "s" }), entry("t2", { customerId: "s" })] });
  expect(shown(list).slice(0, 2)).toEqual([["entry:t1", "possible"], ["entry:t2", "possible"]]);
  expect(list[0]!.doubts).toContain("several_fit");
});

it("two customers with the same name are both offered, with their note", () => {
  const list = find({ customers: [customer("s1", "Shaker", "market"), customer("s2", "Shaker", "temple")] });
  expect(list.map((one) => one.customer?.label).toSorted()).toEqual(["Shaker, market", "Shaker, temple"]);
});

it("several of the same thing are only thought of when the text names it", () => {
  const catalogue = [listed("a", "Hemming", 3_000)];
  expect(find({ catalogue })).toEqual([]);
  expect(find({ catalogue }, { description: "hemming payment" })[0]).toMatchObject({ milli: 3_000, reasons: ["list_price_times", "item_in_text"] });
});

it("a suggestion she refused does not come back", () => {
  expect(find({ catalogue: [listed("a", "Zip repair", 9_000)], rejected: ["sale:a"] })).toEqual([]);
});

describe("what her answer becomes", () => {
  let n = 0;
  const newId = () => `id-${n++}`;
  const form: RowForm = { kind: "sale", customerId: null, newName: "Shaker", orderId: null, item: "Zip repair", listedId: null, quantityMilli: null, pricePaise: null, category: null, rest: false };
  const context = (more: Partial<MatchContext> = {}, changed: Partial<MatchRow> = {}) => ({ ...nothing, ...more, row: { ...row, ...changed } });
  const posts = (built: ReturnType<typeof fromForm>) => ("items" in built ? built.items.map(({ post }) => post) : built);

  it("a sale becomes an order and its payment, never revenue twice", () => {
    const built = posts(fromForm(form, context(), newId));
    expect(built).toMatchObject([{ kind: "order", amountPaise: 9_000, newCustomer: "Shaker", on: "2026-12-10" }, { kind: "payment", amountPaise: 9_000, restAsAdvance: false }]);
  });

  it("asks before the rest becomes an advance", () => {
    expect(fromForm({ ...form, pricePaise: 5_000 }, context(), newId)).toEqual({ problem: "rest" });
    expect(posts(fromForm({ ...form, pricePaise: 5_000, rest: true }, context(), newId))).toMatchObject([{ amountPaise: 5_000 }, { amountPaise: 9_000, restAsAdvance: true }]);
  });

  it("asks who it is when the name is already known, and never mixes in and out", () => {
    expect(fromForm(form, context({ customers: [customer("s", "Shaker")] }), newId)).toEqual({ problem: "name_known" });
    expect(fromForm({ ...form, newName: null }, context(), newId)).toEqual({ problem: "need_customer" });
    expect(fromForm({ ...form, kind: "expense" }, context(), newId)).toEqual({ problem: "gone" });
    expect(fromForm(form, context({}, { direction: "out" }), newId)).toEqual({ problem: "gone" });
    expect(fromForm({ ...form, customerId: "stranger", newName: null }, context(), newId)).toEqual({ problem: "gone" });
  });

  it("an accepted entry is linked and makes no new money, and a changed list makes it void", () => {
    const known = context({ customers: [customer("s", "Shaker")], entries: [entry("t", { customerId: "s" })] });
    const who = { customerId: null, newName: null };
    expect(fromSuggestion("entry:t", false, who, known, newId)).toEqual({ link: "t" });
    expect(fromSuggestion("order:gone", false, who, known, newId)).toEqual({ problem: "gone" });
  });
});
