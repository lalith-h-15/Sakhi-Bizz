// Many random, valid and invalid money events, checked against a separate, deliberately simple model.
// The model never reads the app's tables or views. It remembers how every day ended, so reports of past days are checked too.
import pg from "pg";
import { afterAll, beforeAll, expect, inject, it } from "vitest";
import { addDays, indiaToday, type Day } from "@/lib/dates";
import { ALICE } from "./postgres.mjs";
import { kit, sound, type P } from "./kit";
let pool: pg.Pool; let k: ReturnType<typeof kit>;
beforeAll(() => { pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: 10 }); k = kit(pool); });
afterAll(() => pool.end());
const TODAY = indiaToday();
type O = { id: string; c: string; total: number; paid: number; status: "open" | "done" | "cancelled"; on: Day };
type M = { orders: O[]; adv: Record<string, number>; received: [Day, number, string][]; refunds: [Day, number, string][]; expenses: [Day, number][]; income: [Day, number][] };

for (const seed of [11, 22, 33, 44, 55, 66]) {
  it(`random book ${seed}: every balance, advance and report total agrees with a separate model`, async () => {
    let s = seed; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    const pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)]!;
    const money = () => pick([1, 99, 100, 3333, 50_000, 120_050, 1 + Math.floor(rnd() * 500_000)]);
    await k.call(ALICE, "reset_demo");
    const m: M = { orders: [], adv: {}, received: [], refunds: [], expenses: [], income: [] };
    const customers: string[] = [];
    for (const name of ["Asha", "Bhanu", "Chitra"]) {
      const id = (await k.post(ALICE, [{ kind: "customer", newCustomer: name, newKey: name, on: TODAY }])).entries[0].customerId;
      customers.push(id);
      m.adv[id] = 0;
    }
    const count = { saved: 0, refused: 0, undone: 0 };
    let last: Day = addDays(TODAY, -120);
    const ends = new Map<Day, M>();
    for (let step = 0; step < 170; step++) {
      // Days move forward, as in real use.
      if (rnd() < 0.5 && last < TODAY) last = addDays(last, 1 + Math.floor(rnd() * 2)) > TODAY ? TODAY : addDays(last, 1 + Math.floor(rnd() * 2)) > TODAY ? TODAY : addDays(last, 1);
      const on = last;
      const before = structuredClone(m);
      const c = pick(customers); const hers = m.orders.filter((o) => o.c === c && o.status !== "cancelled"); const o = hers.length ? pick(hers) : null; const a = money();
      const kind = pick(["order", "order", "payment", "payment", "payment", "advance", "use_advance", "refund", "refund_order", "expense", "income", "order_change", "order_cancel", "order_done"]);
      let p: P | null = null; let ok = true; let act = () => {};
      const freeTo = (x: O, keep: number) => { const extra = Math.max(0, x.paid - keep); x.paid -= extra; m.adv[x.c]! += extra; };
      if (kind === "order") { p = { kind, customerId: c, item: "Item " + step, amountPaise: a }; act = () => {}; }
      else if (kind === "payment" && o) { const rest = rnd() < 0.5; const owe = o.total - o.paid; ok = owe >= 1 && (a <= owe || rest); p = { kind, customerId: c, orderId: o.id, amountPaise: a, restAsAdvance: rest, method: pick(["cash", "upi", null]) }; act = () => { const put = Math.min(a, owe); o.paid += put; m.adv[c]! += a - put; m.received.push([on, a, c]); }; }
      else if (kind === "advance") { p = { kind: "payment", customerId: c, amountPaise: a }; act = () => { m.adv[c]! += a; m.received.push([on, a, c]); }; }
      else if (kind === "use_advance" && o) { ok = a <= m.adv[c]! && a <= o.total - o.paid; p = { kind, customerId: c, orderId: o.id, amountPaise: a }; act = () => { m.adv[c]! -= a; o.paid += a; }; }
      else if (kind === "refund") { ok = a <= m.adv[c]!; p = { kind, customerId: c, amountPaise: a }; act = () => { m.adv[c]! -= a; m.refunds.push([on, a, c]); }; }
      else if (kind === "refund_order" && o) { ok = a <= o.paid; p = { kind: "refund", customerId: c, orderId: o.id, amountPaise: a }; act = () => { o.paid -= a; if (a === o.total) o.status = "cancelled"; else o.total -= a; m.refunds.push([on, a, c]); }; }
      else if (kind === "expense") { p = { kind, amountPaise: a, category: "materials", item: "thread" }; act = () => { m.expenses.push([on, a]); }; }
      else if (kind === "income") { p = { kind, amountPaise: a, item: "scrap" }; act = () => { m.income.push([on, a]); }; }
      else if (kind === "order_change" && o) { p = { kind, customerId: c, orderId: o.id, amountPaise: a }; act = () => { freeTo(o, a); o.total = a; }; }
      else if (kind === "order_cancel" && o) { p = { kind, customerId: c, orderId: o.id }; act = () => { freeTo(o, 0); o.status = "cancelled"; }; }
      else if (kind === "order_done" && o) { ok = o.status === "open"; p = { kind, customerId: c, orderId: o.id }; act = () => { o.status = "done"; }; }
      if (!p) continue;
      const r = await k.post(ALICE, [{ ...p, on }]);
      expect({ step, kind, result: r.result }).toEqual({ step, kind, result: ok ? "saved" : "refused" });
      if (ok) {
        act(); if (kind === "order") m.orders.push({ id: r.entries[0].orderId, c, total: a, paid: 0, status: "open", on });
        count.saved++;
        // Every third entry is taken straight back, and then everything is as it was before.
        if (rnd() < 0.33) {
          const u = await k.undo(ALICE, r.entries[0].turnId);
          expect({ step, kind, undo: u.result }).toEqual({ step, kind, undo: "reversed" }); count.undone++;
          Object.assign(m, before, kind === "order" ? { orders: [...before.orders, { ...m.orders.at(-1)!, status: "cancelled" }] } : {});
        }
        ends.set(on, structuredClone(m));
      } else count.refused++;
      if (step % 5 && step !== 169) continue;
      let due = 0;
      for (const id of customers) {
        const d = await k.call(ALICE, "customer_detail", { p_customer_id: id });
        const mine = m.orders.filter((x) => x.c === id);
        expect({ step, adv: d.advancePaise }).toEqual({ step, adv: m.adv[id] });
        const list = Object.fromEntries(d.orders.map((x: { id: string; balancePaise: number; status: string }) => [x.id, [x.balancePaise, x.status]]));
        expect(list).toEqual(Object.fromEntries(mine.map((x) => [x.id, [x.status === "cancelled" ? 0 : x.total - x.paid, x.status]])));
        const owes = mine.reduce((t, x) => t + (x.status === "cancelled" ? 0 : x.total - x.paid), 0); due += owes;
        expect(d.duePaise).toBe(owes);
        // Conservation: money in - money back = money on orders + money ahead.
        const net = m.received.filter(([, , w]) => w === id).reduce((t, [, x]) => t + x, 0) - m.refunds.filter(([, , w]) => w === id).reduce((t, [, x]) => t + x, 0);
        expect(net).toBe(mine.reduce((t, x) => t + x.paid, 0) + m.adv[id]!);
      }
      const from = addDays(TODAY, -Math.floor(rnd() * 120)); const to = addDays(from, Math.floor(rnd() * 40)) > TODAY ? TODAY : addDays(from, Math.floor(rnd() * 10)) > TODAY ? TODAY : addDays(from, 3);
      const inside = (d: Day) => d >= from && d <= to;
      const sum = (l: (readonly [Day, number, ...unknown[]])[]) => l.filter(([d]) => inside(d)).reduce((t, [, x]) => t + x, 0);
      // As it was when the last day of the period ended, whatever happened later.
      const then = [...ends.keys()].filter((d) => d <= to).toSorted().at(-1);
      const orders = (then ? ends.get(then)!.orders : []).filter((x) => x.status !== "cancelled");
      const live = orders.filter((x) => inside(x.on));
      const want = { receivedPaise: sum(m.received), refundPaise: sum(m.refunds), expensePaise: sum(m.expenses), incomePaise: sum(m.income), orderCount: live.length, orderValuePaise: live.reduce((t, x) => t + x.total, 0), duePaise: orders.reduce((t, x) => t + x.total - x.paid, 0) };
      const rep = await k.call(ALICE, "business_report", { p_from: from, p_to: to });
      expect(rep).toMatchObject(want);
      const total = (key: string) => rep.days.reduce((t: number, d: Record<string, number>) => t + d[key]!, 0);
      expect([total("receivedPaise"), total("expensePaise"), total("refundPaise"), total("incomePaise"), total("orderValuePaise")]).toEqual([want.receivedPaise, want.expensePaise, want.refundPaise, want.incomePaise, want.orderValuePaise]);
      const all = await k.call(ALICE, "business_report", { p_from: addDays(TODAY, -400), p_to: TODAY });
      expect(all.duePaise).toBe(due);
      const an = await k.call(ALICE, "business_analytics", { p_from: from, p_to: to });
      expect([an.salesPaise, an.orderCount, an.averagePaise]).toEqual([want.orderValuePaise, want.orderCount, want.orderCount ? Math.floor(want.orderValuePaise / want.orderCount) : null]);
      expect(an.trend.reduce((t: number, x: { salesPaise: number }) => t + x.salesPaise, 0)).toBe(want.orderValuePaise);
      expect(an.trend.reduce((t: number, x: { receivedPaise: number }) => t + x.receivedPaise, 0)).toBe(want.receivedPaise);
      expect(an.methods.reduce((t: number, x: { paise: number }) => t + x.paise, 0)).toBe(want.receivedPaise);
    }
    expect(count.saved).toBeGreaterThan(80);
  });
}

// Entries of any age are taken back, on days in any order. The database refuses what no longer fits, and what it accepts has to add up.
it.each([1, 2, 3, 4])("late take-backs %s: no money appears or disappears, and no report breaks", async (seed) => {
  let s = seed * 7919; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)]!;
  await k.call(ALICE, "reset_demo");
  const c = (await k.post(ALICE, [{ kind: "customer", newCustomer: "Asha", newKey: "a", on: TODAY }])).entries[0].customerId;
  const turns: string[] = []; const results: Record<string, number> = {};
  for (let step = 0; step < 150; step++) {
    const orders = (await k.call(ALICE, "customer_detail", { p_customer_id: c })).orders.filter((o: { status: string }) => o.status !== "cancelled");
    if (turns.length && rnd() < 0.35) {
      const { result } = await k.undo(ALICE, pick(turns)); results[result] = (results[result] ?? 0) + 1;
    } else {
      const kind = pick(["order", "payment", "payment", "use_advance", "refund", "refund", "order_change", "order_change", "order_cancel", "order_done"]);
      const on = addDays(TODAY, -Math.floor(rnd() * 20)); const orderId = orders.length ? pick(orders as { id: string }[]).id : null;
      const r = await k.post(ALICE, [{ kind, customerId: c, on, amountPaise: pick([100, 200, 300, 500, 800]), ...(kind === "order" ? { item: "Blouse" } : kind === "refund" && rnd() < 0.4 ? {} : { orderId }), restAsAdvance: true }]);
      if (r.result === "saved") turns.push(r.entries[0].turnId);
    }
    if (step % 6) continue;
    const d = await k.call(ALICE, "customer_detail", { p_customer_id: c });
    const onOrders = d.orders.reduce((t: number, o: { paidPaise: number }) => t + o.paidPaise, 0);
    expect(d.receivedPaise - d.refundPaise).toBe(onOrders + d.advancePaise);
    expect((await k.call(ALICE, "business_report", { p_from: addDays(TODAY, -400), p_to: TODAY })).duePaise).toBe(d.duePaise);
    const day = addDays(TODAY, -Math.floor(rnd() * 22));
    expect(sound(await k.call(ALICE, "business_report", { p_from: addDays(day, -3), p_to: day }))).toEqual([]);
  }
  expect(results.reversed).toBeGreaterThanOrEqual(5);
});
