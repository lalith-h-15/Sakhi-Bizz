// The defects of the audit of 29 December 2026, AUD-02, 04, 07 and 08, against a real PostgreSQL server.
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest";
import { readStatement } from "@/lib/statement";
import { addDays, indiaToday } from "@/lib/dates";
import { ALICE } from "./postgres.mjs";
import { kit, sound, type P } from "./kit";
let pool: pg.Pool; let k: ReturnType<typeof kit>;
beforeAll(() => { pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: 25 }); k = kit(pool); });
afterAll(() => pool.end());
beforeEach(async () => { await k.call(ALICE, "reset_demo"); });
const T = indiaToday();

const order = (name: string, item: string, paise: number, more: P = {}) => ({ kind: "order", newCustomer: name, newKey: name, item, amountPaise: paise, on: T, ...more });
const load = (lines: string[], user = ALICE) => {
  const s = readStatement(["Date,Narration,Ref No,Debit,Credit", ...lines].join("\n"), { today: T }); if ("problem" in s) throw new Error(s.problem);
  return k.call(user, "import_statement", { p_file: { source: "upi", name: "t.csv", hash: "a".repeat(64), mapping: {} }, p_rows: s.rows, p_skipped: s.skipped, p_agreed: true });
};
const rep = (from = addDays(T, -400), to = T) => k.call(ALICE, "business_report", { p_from: from, p_to: to });

describe("taking back", () => {
  for (const [name, kind] of [["cancellation", "order_cancel"], ["full refund", "refund"]] as const)
    it(`taking back a ${name} gives a finished order its finished state back`, async () => {
      const { entries: [o] } = await k.post(ALICE, [order("Asha", "Blouse", 50_000)]);
      const at = { customerId: o.customerId, orderId: o.orderId, on: T };
      await k.post(ALICE, [{ kind: "payment", amountPaise: 50_000, ...at }]); await k.post(ALICE, [{ kind: "order_done", ...at }]);
      const c = await k.post(ALICE, [{ kind, ...at, ...(kind === "refund" ? { amountPaise: 50_000 } : {}) }]);
      expect((await k.undo(ALICE, c.entries[0].turnId)).result).toBe("reversed");
      expect((await k.call(ALICE, "customer_detail", { p_customer_id: o.customerId })).orders[0].status).toBe("done");
    });
  it("after taking back a cancellation the customer does not owe money she had already paid", async () => {
    const { entries: [o] } = await k.post(ALICE, [order("Asha", "Blouse", 50_000)]);
    const at = { customerId: o.customerId, orderId: o.orderId, on: T };
    await k.post(ALICE, [{ kind: "payment", amountPaise: 50_000, ...at }]);
    const c = await k.post(ALICE, [{ kind: "order_cancel", ...at }]);
    await k.undo(ALICE, c.entries[0].turnId);
    const d = await k.call(ALICE, "customer_detail", { p_customer_id: o.customerId });
    expect({ due: d.duePaise, ahead: d.advancePaise }).toEqual({ due: 0, ahead: 0 });
  });
  it("puts back only what is still unused, and only as much as the order has room for", async () => {
    const { entries: [o] } = await k.post(ALICE, [order("Asha", "Blouse", 50_000)]);
    const at = { customerId: o.customerId, orderId: o.orderId, on: T };
    await k.post(ALICE, [{ kind: "payment", amountPaise: 50_000, ...at }]);
    const c = await k.post(ALICE, [{ kind: "order_cancel", ...at }]);
    await k.post(ALICE, [{ kind: "refund", customerId: o.customerId, amountPaise: 20_000, on: T }]);
    expect(await k.call(ALICE, "saved_entry", { p_turn_id: c.entries[0].turnId })).toMatchObject({ balanceAfterPaise: 20_000, advanceAfterPaise: 0 });
    expect((await k.undo(ALICE, c.entries[0].turnId)).result).toBe("reversed");
    expect(await k.call(ALICE, "customer_detail", { p_customer_id: o.customerId })).toMatchObject({ duePaise: 20_000, advancePaise: 0 });
  });
  it("a lower price and a part refund that are taken back leave the order as it was, and the payment can still be taken back", async () => {
    const { entries: [o] } = await k.post(ALICE, [order("Asha", "Blouse", 50_000)]);
    const at = { customerId: o.customerId, orderId: o.orderId, on: T };
    const paid = await k.post(ALICE, [{ kind: "payment", amountPaise: 40_000, ...at }]);
    for (const step of [{ kind: "order_change", amountPaise: 30_000 }, { kind: "refund", amountPaise: 10_000 }]) {
      const e = await k.post(ALICE, [{ ...step, ...at }]);
      expect((await k.undo(ALICE, e.entries[0].turnId)).result).toBe("reversed");
      expect((await k.call(ALICE, "customer_detail", { p_customer_id: o.customerId }))).toMatchObject({ duePaise: 10_000, advancePaise: 0, orders: [{ totalPaise: 50_000, paidPaise: 40_000 }] });
    }
    expect((await k.undo(ALICE, paid.entries[0].turnId)).result).toBe("reversed");
    expect(await k.call(ALICE, "customer_detail", { p_customer_id: o.customerId })).toMatchObject({ duePaise: 50_000, advancePaise: 0, receivedPaise: 0 });
  });
});
describe("reports of the past", () => {
  it("a paid order that is cancelled later stays paid in the older report, there and in the analysis", async () => {
    const day = addDays(T, -20);
    const { entries: [o] } = await k.post(ALICE, [order("Asha", "Blouse", 50_000, { on: day })]);
    const at = { customerId: o.customerId, orderId: o.orderId };
    await k.post(ALICE, [{ kind: "payment", amountPaise: 50_000, ...at, on: day }]);
    const before = await rep(day, day);
    await k.post(ALICE, [{ kind: "order_cancel", ...at, on: T }]);
    expect(await rep(day, day)).toEqual(before);
    expect(await k.call(ALICE, "business_analytics", { p_from: day, p_to: day })).toMatchObject({ salesPaise: 50_000, orderCount: 1 });
    expect(await rep()).toMatchObject({ orderCount: 0, duePaise: 0 });
  });
  it("an order that was itself taken back is in no report", async () => {
    const day = addDays(T, -20);
    const { entries: [o] } = await k.post(ALICE, [order("Asha", "Blouse", 50_000, { on: day })]);
    await k.undo(ALICE, o.turnId);
    expect(await rep(day, day)).toMatchObject({ orderCount: 0, orderValuePaise: 0, duePaise: 0 });
  });
  it("what was owed on a past day does not change when the price is changed later", async () => {
    const day = addDays(T, -20);
    const { entries: [o] } = await k.post(ALICE, [order("Asha", "Blouse", 50_000, { on: day })]);
    const before = (await rep(day, day)).duePaise;
    await k.post(ALICE, [{ kind: "order_change", customerId: o.customerId, orderId: o.orderId, amountPaise: 80_000, on: T }]);
    expect({ before, after: (await rep(day, day)).duePaise }).toEqual({ before: 50_000, after: 50_000 });
  });
  it("an order cancelled today was still an order in last month's report", async () => {
    const day = addDays(T, -20);
    const { entries: [o] } = await k.post(ALICE, [order("Asha", "Blouse", 50_000, { on: day })]);
    await k.post(ALICE, [{ kind: "order_cancel", customerId: o.customerId, orderId: o.orderId, on: T }]);
    expect((await rep(day, day)).orderValuePaise).toBe(50_000);
  });
  it("no figure of a report can become negative or break the page when days are out of order", async () => {
    for (const [paid, cut] of [[-30, -5], [-5, -30], [0, -30]] as const) {
      const { entries: [o] } = await k.post(ALICE, [order("Asha" + paid, "Blouse", 50_000, { on: addDays(T, -10) })]);
      const at = { customerId: o.customerId, orderId: o.orderId };
      await k.post(ALICE, [{ kind: "payment", amountPaise: 50_000, ...at, on: addDays(T, paid) }]);
      await k.post(ALICE, [{ kind: "refund", amountPaise: 20_000, ...at, on: addDays(T, cut) }]);
    }
    for (let back = 0; back < 35; back += 1) expect(sound(await rep(addDays(T, -back - 3), addDays(T, -back)))).toEqual([]);
  });
});
describe("statements, whole way", () => {
  it("a UPI payment to a customer called by phone number +91: both payments reach her list", async () => {
    const r = await load([`${addDays(T, -9)},Received from 919876543210,,,500`, `${addDays(T, -2)},Received from 919876543210,,,500`]);
    expect((await k.call(ALICE, "statement_book", { p_view: "all" })).counts.all, JSON.stringify(r)).toBe(2);
  });
  it("also when they come in two files, a month apart", async () => {
    await load([`${addDays(T, -40)},Received from 919876543210,,,500`]); await load([`${addDays(T, -2)},Received from 919876543210,,,500`]);
    expect((await k.call(ALICE, "statement_book", { p_view: "all" })).counts.all).toBe(2);
  });
  it("the raw account number of a statement is nowhere in the saved row", async () => {
    await load([`${T},shop,50100123456789,10,`]);
    const { rows } = await pool.query("select to_jsonb(r) as r from public.statement_rows r where user_id = $1", [ALICE]);
    expect(JSON.stringify(rows)).not.toContain("50100123456789");
  });
});
