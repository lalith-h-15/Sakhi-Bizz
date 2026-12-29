// Checks a real Supabase DEVELOPMENT project through its public API, the way the app uses it.
// It saves an invented customer with invented payments for the demo user and empties the account at the end.
// It refuses to start unless HOSTED_DEV_PROJECT names the same project as SUPABASE_URL, and unless the
// demo account is empty, so it can never delete records that someone wants to keep.
import { existsSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, expect, it } from "vitest";
import { readStatement } from "../../lib/statement";

const TABLES = ["customers", "aliases", "orders", "turns", "payments", "payment_allocations", "conversations", "ledger_events", "batches", "cash_entries", "refunds", "refund_parts", "receipts", "evidence_records", "profiles", "catalogue_items", "catalogue_prices", "statement_imports", "statement_rows", "reconciliations", "shares", "share_items", "reviews", "passports", "audit_events", "order_balances", "unused_advances"];
type Book = { id: string; name: string; orders: { id: string; balancePaise: number }[] }[];

let demo: SupabaseClient;
let other: SupabaseClient;
let visitor: SupabaseClient;
let ready = false;

function setting(name: string): string {
  const value = process.env[name]?.trim();
  // The name only, never a value.
  if (!value) throw new Error(`BLOCKED: ${name} is missing from .env.local. Nothing was sent.`);
  return value;
}

async function rpc(client: SupabaseClient, name: string, args?: Record<string, unknown>) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(`${name} failed (${error.code})`);
  return data;
}
const confirm = (client: SupabaseClient, id: string) => rpc(client, "confirm_turn", { p_turn_id: id });
async function meena() {
  const customer = ((await rpc(demo, "payment_book")) as Book).find((c) => c.name === "Meena")!;
  return { customer: customer.id, order: customer.orders[0]!.id, balance: customer.orders[0]!.balancePaise };
}
const propose = (client: SupabaseClient, to: { customer: string; order: string }, paise: number) =>
  rpc(client, "propose_payment", { p_input_kind: "typed", p_language: "en", p_input_text: "hosted check", p_customer_id: to.customer, p_order_id: to.order, p_amount_paise: paise });

/** An empty account, then one customer who ordered a blouse for 500, through the review list like in the app. */
async function start() {
  await rpc(demo, "reset_demo");
  const id = crypto.randomUUID();
  const post = { kind: "order", newCustomer: "Meena", newKey: "meena", item: "Blouse", amountPaise: 50_000, on: today() };
  const item = { id, said: "hosted check", inputKind: "typed", post };
  const list = await rpc(demo, "save_batch", { p_batch_id: null, p_version: null, p_language: "en", p_items: [item] });
  expect(await rpc(demo, "confirm_batch", { p_batch_id: list.id, p_version: list.version, p_item_ids: [id] })).toMatchObject({ result: "saved" });
}
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format();

beforeAll(async () => {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = setting("SUPABASE_URL");
  const key = setting("SUPABASE_PUBLISHABLE_KEY");
  if (new URL(url).hostname.split(".")[0] !== setting("HOSTED_DEV_PROJECT")) {
    throw new Error("BLOCKED: HOSTED_DEV_PROJECT is not the project in SUPABASE_URL. Nothing was sent.");
  }
  const people = [
    [setting("DEMO_EMAIL"), setting("HOSTED_DEMO_PASSWORD")],
    [setting("HOSTED_OTHER_EMAIL"), setting("HOSTED_OTHER_PASSWORD")],
  ] as const;
  const connect = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  visitor = connect();
  const [first, second] = await Promise.all(
    people.map(async ([email, password]) => {
      const client = connect();
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw new Error(`Sign-in failed (${error.code ?? error.status})`);
      return client;
    }),
  );
  demo = first!;
  other = second!;
  const kept = await demo.from("turns").select("id").limit(1);
  const customers = await demo.from("customers").select("id").limit(1);
  if (kept.error || customers.error) throw new Error("BLOCKED: the tables could not be read. Are all six migrations in place?");
  if (kept.data.length + customers.data.length > 0) {
    throw new Error("BLOCKED: the demo account has records. Empty it first in the app under Settings, if nobody needs them. Nothing was sent.");
  }
  // The first write. It fails for anyone who is not a named demo user.
  await start();
  ready = true;
});
afterAll(async () => {
  if (ready) await rpc(demo, "reset_demo");
});

it("refuses a wrong password", async () => {
  const { error } = await visitor.auth.signInWithPassword({ email: process.env.DEMO_EMAIL!.trim(), password: "not the password" });
  expect(error?.code).toBe("invalid_credentials");
});

it("shows a signed-out visitor nothing", async () => {
  for (const table of TABLES) expect((await visitor.from(table).select("*").limit(1)).error, table).not.toBeNull();
  for (const name of ["payment_book", "today_summary", "open_conversation", "reset_demo"]) expect((await visitor.rpc(name)).error, name).not.toBeNull();
});

it("shows each user only their own rows", async () => {
  const mine = (await demo.auth.getUser()).data.user!.id;
  for (const table of ["customers", "orders", "turns", "batches", "ledger_events"]) {
    expect((await demo.from(table).select("user_id")).data!.length, table).toBeGreaterThan(0);
    const { data, error } = await other.from(table).select("user_id").eq("user_id", mine);
    expect({ error, data }, table).toEqual({ error: null, data: [] });
  }
});

it("lets nobody write to a table directly", async () => {
  const mine = (await demo.auth.getUser()).data.user!.id;
  for (const table of TABLES) {
    // 42501 is "permission denied". The two views may answer 55000, "cannot be written to", instead.
    const refusals = table === "order_balances" || table === "unused_advances" ? ["42501", "55000"] : ["42501"];
    expect(refusals, `insert ${table}`).toContain((await demo.from(table).insert({ user_id: mine })).error?.code);
    expect(refusals, `delete ${table}`).toContain((await demo.from(table).delete().eq("user_id", mine)).error?.code);
  }
  expect((await demo.from("payments").update({ amount_paise: 1 }).eq("user_id", mine)).error?.code).toBe("42501");
  expect((await demo.from("ledger_events").update({ event: "x" }).eq("user_id", mine)).error?.code).toBe("42501");
});

it("refuses another user's card", async () => {
  const target = await meena();
  const card = await propose(demo, target, 10_000);
  expect(await confirm(other, card.turnId)).toEqual({ result: "not_found" });
  expect(await propose(other, target, 10_000)).toEqual({ result: "not_found" });
  expect((await meena()).balance).toBe(target.balance);
});

it("keeps her conversation and the private functions to herself", async () => {
  const mine = (await demo.auth.getUser()).data.user!.id;
  const target = await meena();
  await rpc(demo, "ask_question", {
    p_conversation_id: null, p_version: null, p_restart: true, p_input_kind: "typed", p_language: "en", p_input_text: "hosted check",
    p_kind: "payment", p_customer_id: target.customer, p_order_id: null, p_item: null, p_amount_paise: null, p_as_advance: false,
    p_question: { ask: "amount", name: "Meena" }, p_options: [],
  });
  expect((await demo.from("conversations").select("id").eq("status", "open")).data).toHaveLength(1);
  expect((await other.from("conversations").select("id").eq("user_id", mine)).data).toEqual([]);
  expect(await rpc(other, "open_conversation")).toBeNull();
  await rpc(demo, "cancel_conversation");
  // Supabase's API offers only the public schema, so a private function looks as if it did not exist.
  for (const client of [visitor, demo]) {
    expect((await client.rpc("reset_demo_data")).error?.code).toBe("PGRST202");
    expect((await client.schema("private").rpc("reset_demo_data")).error?.code).toBe("PGRST106");
  }
});

it("refuses the demo reset to a user who is not a demo user", async () => {
  expect((await other.rpc("reset_demo")).error?.code).toBe("42501");
});

it("takes an entry back once, and keeps the original and the reason", async () => {
  const before = await meena();
  const card = await propose(demo, before, 10_000);
  await confirm(demo, card.turnId);
  const entry = await rpc(demo, "saved_entry", { p_turn_id: card.turnId });
  const back = (client: SupabaseClient, balance = entry.balanceBeforePaise) =>
    rpc(client, "reverse_turn", { p_turn_id: card.turnId, p_reason: "wrong_amount", p_balance_paise: balance, p_advance_paise: entry.advanceBeforePaise });
  expect(await back(other)).toEqual({ result: "not_found" });
  expect(await back(demo, 1)).toMatchObject({ result: "stale" });
  const replies = await Promise.all(Array.from({ length: 5 }, () => back(demo)));
  expect(replies.filter((r) => r.result === "reversed")).toHaveLength(1);
  expect((await meena()).balance).toBe(before.balance);
  expect((await demo.from("payments").select("amount_paise, voided_at").eq("turn_id", card.turnId)).data).toEqual([{ amount_paise: 10_000, voided_at: expect.any(String) }]);
  expect((await demo.from("ledger_events").select("event, reason").eq("turn_id", card.turnId).eq("event", "reversed")).data).toEqual([{ event: "reversed", reason: "wrong_amount" }]);
  expect(await confirm(demo, card.turnId)).toEqual({ result: "not_pending" });
});

it("saves one card once, however many requests confirm it", async () => {
  const before = await meena();
  const card = await propose(demo, before, 10_000);
  const replies = await Promise.all(Array.from({ length: 8 }, () => confirm(demo, card.turnId)));
  expect(replies.filter((r) => r.result === "confirmed")).toHaveLength(1);
  expect(replies.filter((r) => r.result === "already_confirmed")).toHaveLength(7);
  expect((await meena()).balance).toBe(before.balance - 10_000);
});

it("does not let two payments use the same balance", async () => {
  const before = await meena();
  const cards = [await propose(demo, before, before.balance), await propose(demo, before, before.balance)];
  const replies = await Promise.all(cards.map((card) => confirm(demo, card.turnId)));
  expect(replies.map((r) => r.result).toSorted()).toEqual(["confirmed", "over_balance"]);
  await start();
});

it("refuses more than is owed, nothing, and parts of a paisa", async () => {
  const target = await meena();
  expect(await propose(demo, target, target.balance + 1)).toMatchObject({ result: "over_balance" });
  expect(await propose(demo, target, 0)).toEqual({ result: "bad_amount" });
  await expect(propose(demo, target, 100.5)).rejects.toThrow("22P02");
  expect((await meena()).balance).toBe(target.balance);
});

it("saves a list once, reports it, and makes one receipt, all closed to others", async () => {
  const before = await rpc(demo, "business_report", { p_from: today(), p_to: today() });
  const ids = [crypto.randomUUID(), crypto.randomUUID()];
  const { customer, order } = await meena();
  const items = [
    { id: ids[0], said: "hosted check", inputKind: "typed", post: { kind: "payment", customerId: customer, orderId: order, amountPaise: 20_000, on: today() } },
    { id: ids[1], said: "hosted check", inputKind: "typed", post: { kind: "expense", category: "materials", item: "thread", amountPaise: 4_000, on: today() } },
  ];
  const list = await rpc(demo, "save_batch", { p_batch_id: null, p_version: null, p_language: "en", p_items: items });
  const args = { p_batch_id: list.id, p_version: list.version, p_item_ids: ids };
  expect((await rpc(other, "confirm_batch", args)).result).toBe("not_found");
  const replies = await Promise.all(Array.from({ length: 5 }, () => rpc(demo, "confirm_batch", args)));
  expect(replies.filter((r) => r.result === "saved")).toHaveLength(1);

  const after = await rpc(demo, "business_report", { p_from: today(), p_to: today() });
  expect(after.receivedPaise - before.receivedPaise).toBe(20_000);
  expect(after.expensePaise - before.expensePaise).toBe(4_000);
  expect(await rpc(other, "business_report", { p_from: today(), p_to: today() })).toMatchObject({ receivedPaise: 0, expensePaise: 0 });

  const turnId = replies.find((r) => r.result === "saved").entries[0].turnId;
  const [first, second] = [await rpc(demo, "issue_receipt", { p_turn_id: turnId }), await rpc(demo, "issue_receipt", { p_turn_id: turnId })];
  expect(first.number).toBe(second.number);
  expect(await rpc(other, "issue_receipt", { p_turn_id: turnId })).toEqual({ result: "not_found" });
  expect(await rpc(other, "entry_detail", { p_turn_id: turnId })).toBeNull();
});

it("keeps a price list and an imported statement, counts nothing before she decides, and shows it to nobody else", async () => {
  const listed = await rpc(demo, "save_catalogue_item", { p_id: null, p_item: { name: "Hosted check", kind: "service", unit: "piece", category: null, otherNames: null, active: true, pricePaise: 9_000, from: today() } });
  expect(listed.result).toBe("saved");
  const file = readStatement(`Date,Narration,Ref No,Debit,Credit\n${today()},UPI/CR/412345678901/SHAKER/YESB,412345678901,,90`, { today: today() });
  if ("problem" in file) throw new Error(file.problem);
  const load = () => rpc(demo, "import_statement", {
    p_file: { source: "upi", name: "hosted.csv", hash: "a".repeat(64), mapping: {} }, p_rows: file.rows.map((row) => ({ ...row, twin: undefined })), p_skipped: [], p_agreed: true,
  });
  const report = () => rpc(demo, "business_report", { p_from: today(), p_to: today() });
  const before = await report();
  expect(await load()).toMatchObject({ result: "imported", new: 1 });
  expect(await load()).toMatchObject({ new: 0, duplicates: 1 });
  expect(await report()).toEqual(before);
  const row = (await rpc(demo, "statement_book", { p_view: "todo" })).rows[0];
  expect(row).toMatchObject({ amountPaise: 9_000, counterparty: "SHAKER", state: "open" });
  expect((await rpc(demo, "match_context", { p_row_id: row.id })).catalogue).toMatchObject([{ id: listed.id, pricePaise: 9_000, pricedLater: false }]);

  expect(await rpc(other, "match_context", { p_row_id: row.id })).toBeNull();
  expect(await rpc(other, "decide_row", { p_row_id: row.id, p_choice: { do: "set", state: "personal", language: "en" } })).toEqual({ result: "not_found" });
  expect((await other.from("statement_rows").select("id").eq("id", row.id)).data).toEqual([]);
  expect(await rpc(demo, "decide_row", { p_row_id: row.id, p_choice: { do: "set", state: "personal", language: "en" } })).toEqual({ result: "done" });
  expect(await report()).toEqual(before);
  // Nobody is a reviewer by themselves, and a visitor learns nothing from an invented passport code.
  expect(await rpc(other, "review_queue")).toEqual([]);
  expect(await rpc(visitor, "passport_check", { p_id: crypto.randomUUID() })).toBeNull();
});
