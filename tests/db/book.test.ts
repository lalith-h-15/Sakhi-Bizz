// The whole business book against a real PostgreSQL server: what she said is worked out by the
// app's own code, saved and confirmed by the database, and read back through reports and history.
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest";
import { afterSaving, answerItem, editItem, readEvents, resolveBatch, type Book, type StoredItem } from "@/lib/batch";
import { addDays, indiaToday, monthRange } from "@/lib/dates";
import type { SaidEvent } from "@/lib/events";
import { ALICE, asUser, BINDU, rpc } from "./postgres.mjs";

type Entry = { itemId: string; turnId: string; orderId: string | null; customerId: string | null; balanceBeforePaise: number | null; advanceBeforePaise: number; amountPaise: number; blocked: string | null };
type Context = Book & { batch: { id: string; version: number; items: StoredItem[] } | null };

let pool: pg.Pool;
beforeAll(() => void (pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: 25 })));
afterAll(() => pool.end());
const call = (user: string | null, name: string, args?: Record<string, unknown>) => asUser(pool, user, (client) => rpc(client, name, args));
beforeEach(async () => {
  await call(ALICE, "reset_demo");
  await call(BINDU, "reset_demo");
});

const TODAY = indiaToday();
const said = (type: SaidEvent["type"], more: Partial<SaidEvent> = {}): SaidEvent => ({
  type, customer_name: null, customer_name_latin: null, item: null, amount_rupees: null, advance_rupees: null, is_advance: false,
  day_said: null, due_said: null, category: null, purpose: type === "expense" ? "business" : "unsure", method: null, ...more,
});
const context = (user = ALICE): Promise<Context> => call(user, "batch_context");
const newId = () => crypto.randomUUID();

/** Puts events on the list and returns it, like the app does. */
async function list(events: SaidEvent[], user = ALICE) {
  const book = await context(user);
  const items = [...(book.batch?.items ?? []), ...readEvents(events, "her words", "voice", book.today, newId)];
  return keep(items, user);
}
async function keep(items: StoredItem[], user = ALICE) {
  const book = await context(user);
  const resolved = resolveBatch(items, book);
  const saved = await call(user, "save_batch", {
    p_batch_id: book.batch?.id ?? null, p_version: book.batch?.version ?? null, p_language: "en", p_items: items.map((item, at) => ({ ...item, post: resolved[at]!.post })),
  });
  expect(saved.result).toBe("saved");
  return { id: saved.id as string, version: saved.version as number, items, resolved };
}
type List = Awaited<ReturnType<typeof keep>>;
const confirm = (batch: { id: string; version: number }, ids: string[], user = ALICE) =>
  call(user, "confirm_batch", { p_batch_id: batch.id, p_version: batch.version, p_item_ids: ids });
const ready = ({ items, resolved }: List) => items.filter((_, at) => resolved[at]!.post).map(({ id }) => id);
async function save(events: SaidEvent[], user = ALICE): Promise<Entry[]> {
  const batch = await list(events, user);
  expect(batch.resolved.map(({ view }) => view.question)).toEqual(batch.items.map(() => null));
  const reply = await confirm(batch, ready(batch), user);
  expect(reply.result).toBe("saved");
  return reply.entries;
}
const report = (from = TODAY, to = TODAY, user = ALICE) => call(user, "business_report", { p_from: from, p_to: to });
const history = (args: Record<string, unknown> = {}, user = ALICE) => call(user, "entry_history", args);
async function reverse(turn: string, user = ALICE) {
  const entry = await call(user, "saved_entry", { p_turn_id: turn });
  return call(user, "reverse_turn", { p_turn_id: turn, p_reason: "mistake", p_balance_paise: entry?.balanceBeforePaise ?? null, p_advance_paise: entry?.advanceBeforePaise ?? 0 });
}

const FIVE = [
  said("payment", { customer_name: "Fatima", amount_rupees: "500" }),
  said("payment", { customer_name: "Lakshmi", amount_rupees: "1000" }),
  said("order", { customer_name: "Meena", item: "blouse", amount_rupees: "800" }),
  said("expense", { item: "thread and cloth", amount_rupees: "200", category: "materials" }),
  said("payment", { customer_name: "Fatima", amount_rupees: "300", method: "upi" }),
];

describe("several events from one recording", () => {
  it("saves five separate events, once, and adds them up in the database", async () => {
    const batch = await list(FIVE);
    const ids = ready(batch);
    expect(ids).toHaveLength(5);
    const first = await confirm(batch, ids);
    expect(first.result).toBe("saved");
    expect(first.entries.map((entry: Entry & { kind: string }) => [entry.kind, entry.amountPaise])).toEqual([
      ["order", 80_000], ["payment", 50_000], ["payment", 100_000], ["payment", 30_000], ["expense", 20_000]]);
    // The same tap again, for example because the first answer got lost.
    const again = await confirm(batch, ids);
    expect(again.result).toBe("already_saved");
    expect(again.entries.map((entry: Entry) => entry.turnId)).toEqual(first.entries.map((entry: Entry) => entry.turnId));
    expect(await report()).toMatchObject({
      receivedPaise: 180_000, paymentCount: 3, expensePaise: 20_000, orderCount: 1, orderValuePaise: 80_000, duePaise: 80_000, entryCount: 5, refundPaise: 0 });
    expect((await context()).customers.map(({ name }) => name).toSorted()).toEqual(["Fatima", "Lakshmi", "Meena"]);
    expect((await context()).batch).toBeNull();
  });

  it("two confirmations at the same moment save it once", async () => {
    const batch = await list(FIVE);
    const replies = await Promise.all(Array.from({ length: 6 }, () => confirm(batch, ready(batch))));
    expect(replies.map(({ result }) => result).toSorted()).toEqual(["already_saved", "already_saved", "already_saved", "already_saved", "already_saved", "saved"]);
    expect((await history()).entries).toHaveLength(5);
  });

  it("saves ten events, with an order and its advance", async () => {
    const entries = await save([
      ...["Asha", "Bhavani", "Chandrika", "Deepa"].map((customer_name, n) => said("order", { customer_name, item: "saree fall", amount_rupees: String(100 * (n + 1)), advance_rupees: n ? null : "40" })),
      said("payment", { customer_name: "Bhavani", amount_rupees: "200" }),
      said("payment", { customer_name: "Chandrika", amount_rupees: "100" }),
      ...(["transport", "rent", "electricity"] as const).map((category) => said("expense", { category, amount_rupees: "50" })),
      said("income", { item: "sold scrap", amount_rupees: "70" }),
    ]);
    expect(entries).toHaveLength(11);
    expect(await report()).toMatchObject({ receivedPaise: 34_000, partialCount: 2, fullCount: 1, expensePaise: 15_000, incomePaise: 7_000, orderCount: 4, duePaise: 100_000 - 34_000 });
  });

  it("keeps the clear events when one needs an answer, and takes the answer later", async () => {
    const batch = await list([FIVE[0]!, said("payment", { customer_name: "Zoya" })]);
    expect(batch.resolved[1]!.view.question).toEqual({ ask: "amount" });
    // An event with an open question can never be saved.
    expect((await confirm(batch, batch.items.map(({ id }) => id))).result).toBe("stale");
    const reply = await confirm(batch, ready(batch));
    expect(reply.entries).toHaveLength(1);
    const rest = (await context()).batch!;
    expect(rest.items).toHaveLength(1);
    const item = rest.items[0]!;
    const fixed = await keep(editItem(rest.items, item.id, { ...item.event, amountPaise: 9_900 }, null)!);
    expect((await confirm(fixed, ready(fixed))).entries[0]).toMatchObject({ customerName: "Zoya", amountPaise: 9_900 });
  });

  it("saves nothing at all when one of them is refused", async () => {
    await save([FIVE[2]!]);
    const batch = await list([said("expense", { category: "rent", amount_rupees: "100" }), said("payment", { customer_name: "Meena", amount_rupees: "800" })]);
    // The order got paid on another phone in the meantime.
    const { orders, customers } = await context();
    const paid = await call(ALICE, "propose_step", {
      p_conversation_id: null, p_version: null, p_restart: false, p_input_kind: "typed", p_language: "en", p_input_text: "x", p_kind: "payment",
      p_customer_id: customers[0]!.id, p_order_id: orders[0]!.id, p_amount_paise: 50_000, p_rest_as_advance: false,
    });
    expect((await call(ALICE, "confirm_turn", { p_turn_id: paid.card.turnId })).result).toBe("confirmed");
    expect(await confirm(batch, ready(batch))).toMatchObject({ result: "refused", why: "over_balance" });
    expect(await report()).toMatchObject({ expensePaise: 0, receivedPaise: 50_000 });
  });

  it("asks before it takes a similar name as the same person, and remembers the answer once confirmed", async () => {
    await save([said("order", { customer_name: "Lakshmi", item: "blouse", amount_rupees: "300" })]);
    const batch = await list([said("payment", { customer_name: "Laxmi", amount_rupees: "300" })]);
    expect(batch.resolved[0]!.view.question).toEqual({ ask: "same_person", name: "Laxmi" });
    const answered = await keep(answerItem(batch.items, batch.items[0]!.id, 0, await context(), newId)!);
    expect((await confirm(answered, ready(answered))).entries[0]).toMatchObject({ customerName: "Lakshmi", balanceAfterPaise: 30_000, balanceBeforePaise: 0 });
    expect((await context()).customers).toEqual([expect.objectContaining({ aliases: ["Laxmi"] })]);
  });
});

describe("orders, refunds and corrections", () => {
  it("changes an order below what was paid, and the rest becomes an advance", async () => {
    await save([said("order", { customer_name: "Meena", item: "lehenga", amount_rupees: "1000", advance_rupees: "800" })]);
    const [change] = await save([said("order_change", { customer_name: "Meena", item: "lehenga", amount_rupees: "600" })]);
    expect((await context()).orders[0]).toMatchObject({ totalPaise: 60_000, paidPaise: 60_000, balancePaise: 0 });
    expect((await context()).customers[0]!.advancePaise).toBe(20_000);
    expect((await reverse(change!.turnId)).result).toBe("reversed");
    expect((await context()).orders[0]!.totalPaise).toBe(100_000);
  });

  it("cancels an order, keeps the money visible and gives it back as a refund", async () => {
    await save([said("order", { customer_name: "Meena", item: "lehenga", amount_rupees: "1000", advance_rupees: "400" })]);
    await save([said("order_cancel", { customer_name: "Meena", item: "lehenga" })]);
    expect((await context()).customers[0]!.advancePaise).toBe(40_000);
    const [refund] = await save([said("refund", { customer_name: "Meena", amount_rupees: "400" })]);
    expect((await context()).customers[0]!.advancePaise).toBe(0);
    expect(await report()).toMatchObject({ receivedPaise: 40_000, refundPaise: 40_000, refundCount: 1, cancelledCount: 1, duePaise: 0, orderValuePaise: 0 });
    // Taken back, the money is there again.
    expect((await reverse(refund!.turnId)).result).toBe("reversed");
    expect(await report()).toMatchObject({ refundPaise: 0, reversedCount: 1, reversedPaise: 40_000 });
    expect((await context()).customers[0]!.advancePaise).toBe(40_000);
  });

  it("gives part of a paid order back without making her owe it again", async () => {
    await save([said("order", { customer_name: "Meena", item: "lehenga", amount_rupees: "1000", advance_rupees: "1000" })]);
    const batch = await list([said("refund", { customer_name: "Meena", amount_rupees: "250" })]);
    expect(batch.resolved[0]!.view.question).toMatchObject({ ask: "refund_from" });
    const answered = await keep(answerItem(batch.items, batch.items[0]!.id, 0, await context(), newId)!);
    const { entries } = await confirm(answered, ready(answered));
    expect((await context()).orders[0]).toMatchObject({ totalPaise: 75_000, balancePaise: 0 });
    expect((await reverse(entries[0].turnId)).result).toBe("reversed");
    expect((await context()).orders[0]).toMatchObject({ totalPaise: 100_000 });
  });

  it("will not take back an order that has money on it", async () => {
    const entries = await save([said("order", { customer_name: "Meena", item: "lehenga", amount_rupees: "1000", advance_rupees: "400" })]);
    expect(await reverse(entries[0]!.turnId)).toMatchObject({ result: "blocked", entry: { blocked: "order_has_money" } });
    expect((await reverse(entries[1]!.turnId)).result).toBe("reversed");
    expect((await reverse(entries[0]!.turnId)).result).toBe("reversed");
    expect(await report()).toMatchObject({ receivedPaise: 0, orderCount: 0, duePaise: 0, reversedCount: 2 });
  });
});

describe("other days", () => {
  const yesterday = addDays(TODAY, -1);
  it("puts every event on its own day, and older reports stay as they were", async () => {
    await save([
      said("order", { customer_name: "Meena", item: "blouse", amount_rupees: "800", day_said: "40 days ago" }),
      said("payment", { customer_name: "Meena", amount_rupees: "300", day_said: "1 days ago" }),
      said("expense", { category: "materials", amount_rupees: "50" }),
    ]);
    expect(await report(yesterday, yesterday)).toMatchObject({ receivedPaise: 30_000, partialCount: 1, orderCount: 0, duePaise: 50_000, expensePaise: 0 });
    expect(await report()).toMatchObject({ receivedPaise: 0, expensePaise: 5_000, duePaise: 50_000 });
    const old = addDays(TODAY, -40);
    expect(await report(old, old)).toMatchObject({ orderCount: 1, orderValuePaise: 80_000, duePaise: 80_000, receivedPaise: 0 });
    const month = monthRange(old.slice(0, 7), TODAY)!;
    expect(await report(month.from, month.to)).toMatchObject({ orderCount: 1, days: expect.arrayContaining([expect.objectContaining({ day: old, orderValuePaise: 80_000 })]) });
    expect(await report("2001-01-01", "2001-12-31")).toMatchObject({ entryCount: 0, duePaise: 0, customers: [], days: [] });
  });

  it("refuses a day that has not come yet", async () => {
    const batch = await list([FIVE[3]!]);
    const items = batch.items.map((item, at) => ({ ...item, post: { ...batch.resolved[at]!.post, on: addDays(TODAY, 1) } }));
    const saved = await call(ALICE, "save_batch", { p_batch_id: batch.id, p_version: batch.version, p_language: "en", p_items: items });
    expect(await confirm(saved, [items[0]!.id])).toMatchObject({ result: "refused", why: "bad_date" });
  });
});

describe("history", () => {
  it("searches, filters and pages without a gap or a repeat", async () => {
    await save(FIVE);
    await save(Array.from({ length: 12 }, (_, n) => said("expense", { category: "transport", item: `bus ${n}`, amount_rupees: String(n + 1), day_said: `${n} days ago` })));
    const seen: string[] = [];
    let before: { on: string; seq: number } | null = null;
    for (;;) {
      const page: { entries: { turnId: string; on: string; seq: number }[]; more: boolean } = await history({ p_limit: 5, p_before_on: before?.on ?? null, p_before_seq: before?.seq ?? null });
      seen.push(...page.entries.map(({ turnId }) => turnId));
      before = page.entries.at(-1)!;
      if (!page.more) break;
    }
    expect(seen).toHaveLength(17);
    expect(new Set(seen).size).toBe(17);
    expect((await history({ p_search: "fati" })).entries).toHaveLength(2);
    expect((await history({ p_search: "bus 7" })).entries).toHaveLength(1);
    expect((await history({ p_search: "50%_" })).entries).toHaveLength(0);
    expect((await history({ p_kinds: ["order"] })).entries).toHaveLength(1);
    expect((await history({ p_kinds: ["expense"], p_from: addDays(TODAY, -3), p_to: addDays(TODAY, -1) })).entries).toHaveLength(3);
  });
});

describe("receipts, evidence and other accounts", () => {
  it("gives one number for each payment, and none for anything else", async () => {
    const [order, payment, second] = await save([FIVE[2]!, FIVE[0]!, FIVE[1]!]);
    const issue = (turn: string, user = ALICE) => call(user, "issue_receipt", { p_turn_id: turn });
    const [a, b] = await Promise.all([issue(payment!.turnId), issue(second!.turnId)]);
    expect([a.number.slice(-4), b.number.slice(-4)].toSorted()).toEqual(["0001", "0002"]);
    expect((await issue(payment!.turnId)).number).toBe(a.number);
    expect(await issue(order!.turnId)).toEqual({ result: "not_found" });
    expect(await issue(payment!.turnId, BINDU)).toEqual({ result: "not_found" });
    await reverse(payment!.turnId);
    expect(await issue(payment!.turnId)).toEqual({ result: "reversed" });
  });

  it("only says that a document is there when there is one, and lets only a named SHG attest", async () => {
    const [entry] = await save([FIVE[0]!]);
    const turn = entry!.turnId;
    expect((await call(ALICE, "passport", { p_from: TODAY, p_to: TODAY })).evidence).toEqual({ self_reported: 1, document_supported: 0, reconciled: 0, shg_attested: 0 });
    expect(await call(ALICE, "attest_entry", { p_turn_id: turn })).toEqual({ result: "not_found" });
    expect(await call(BINDU, "attest_entry", { p_turn_id: turn })).toEqual({ result: "not_found" });
    expect(await call(BINDU, "add_document", { p_turn_id: turn, p_file_type: "image/png", p_file_base64: "aGk=" })).toEqual({ result: "not_found" });
    expect(await call(ALICE, "add_document", { p_turn_id: turn, p_file_type: "image/png", p_file_base64: "aGk=" })).toEqual({ result: "added" });
    const detail = await call(ALICE, "entry_detail", { p_turn_id: turn });
    expect(detail).toMatchObject({ said: "her words", evidence: ["document_supported"], proofs: [{ level: "document_supported", hasFile: true }] });
    expect(await call(ALICE, "document_file", { p_evidence_id: detail.proofs[0].id })).toEqual({ type: "image/png", base64: "aGk=" });
    expect(await call(BINDU, "document_file", { p_evidence_id: detail.proofs[0].id })).toBeNull();

    await pool.query("insert into private.shg_attesters (member_id, attester_id) values ($1, $2) on conflict do nothing", [ALICE, BINDU]);
    expect(await call(BINDU, "attest_entry", { p_turn_id: turn })).toEqual({ result: "attested" });
    await pool.query("delete from private.shg_attesters");
    expect((await call(ALICE, "passport", { p_from: TODAY, p_to: TODAY })).evidence).toEqual({ self_reported: 0, document_supported: 1, reconciled: 0, shg_attested: 1 });
  });

  it("shows another user nothing, anywhere", async () => {
    const entries = await save(FIVE);
    const customer = entries[0]!.customerId;
    expect((await history({}, BINDU)).entries).toEqual([]);
    expect(await report(TODAY, TODAY, BINDU)).toMatchObject({ entryCount: 0, receivedPaise: 0, customers: [] });
    expect(await call(BINDU, "customer_detail", { p_customer_id: customer })).toBeNull();
    expect(await call(BINDU, "entry_detail", { p_turn_id: entries[0]!.turnId })).toBeNull();
    expect(await call(BINDU, "update_customer", { p_customer_id: customer, p_name: "Mine", p_note: null })).toEqual({ result: "not_found" });
    expect(await reverse(entries[0]!.turnId, BINDU)).toEqual({ result: "not_found" });
    const batch = await list([{ ...FIVE[0]!, amount_rupees: "77" }]);
    expect((await confirm(batch, ready(batch), BINDU)).result).toBe("not_found");
    for (const table of ["batches", "cash_entries", "refunds", "refund_parts", "receipts", "evidence_records", "profiles", "turns", "customers"]) {
      expect((await asUser(pool, BINDU, (client) => client.query(`select * from public.${table} where user_id <> $1`, [BINDU]))).rows).toEqual([]);
      await expect(asUser(pool, BINDU, (client) => client.query(`delete from public.${table}`))).rejects.toThrow(/permission denied/);
    }
    // An order of someone else cannot be slipped into a list.
    const item = { ...batch.items[0]!, id: newId() };
    const post = { ...batch.resolved[0]!.post!, customerId: customer };
    const saved = await call(BINDU, "save_batch", { p_batch_id: null, p_version: null, p_language: "en", p_items: [{ ...item, post }] });
    expect(await confirm(saved, [item.id], BINDU)).toMatchObject({ result: "refused", why: "not_found" });
  });
});

it("points the rest of a list at the orders that were just saved", async () => {
  const batch = await list([said("order", { customer_name: "Meena", item: "blouse", amount_rupees: "800", advance_rupees: "100" })]);
  const reply = await confirm(batch, [batch.items[0]!.id]);
  const now = await context();
  const rest = await keep(afterSaving(now.batch!.items, reply.entries));
  expect(rest.resolved[0]!.view).toMatchObject({ question: null, order: "blouse", balanceAfterPaise: 70_000 });
  expect((await confirm(rest, ready(rest))).result).toBe("saved");
});
