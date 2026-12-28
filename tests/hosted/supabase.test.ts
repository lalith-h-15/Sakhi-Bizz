// Checks a real Supabase DEVELOPMENT project through its public API, the way the app uses it.
// It saves invented payments for the demo user and puts the demo data back at the end.
// It refuses to start unless HOSTED_DEV_PROJECT names the same project as SUPABASE_URL,
// and the demo reset only works for a user that you named as a demo user.
import { existsSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, expect, it } from "vitest";

const TABLES = ["customers", "aliases", "orders", "turns", "payments", "payment_allocations", "conversations", "ledger_events", "order_balances", "unused_advances"];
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
  // The first write. It fails for anyone who is not a named demo user.
  await rpc(demo, "reset_demo");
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
  for (const table of ["customers", "orders", "payments", "ledger_events"]) {
    if (table !== "ledger_events") expect((await demo.from(table).select("user_id")).data!.length, table).toBeGreaterThan(0);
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
  await rpc(demo, "reset_demo");
});

it("refuses more than is owed, nothing, and parts of a paisa", async () => {
  const target = await meena();
  expect(await propose(demo, target, target.balance + 1)).toMatchObject({ result: "over_balance" });
  expect(await propose(demo, target, 0)).toEqual({ result: "bad_amount" });
  await expect(propose(demo, target, 100.5)).rejects.toThrow("22P02");
  expect((await meena()).balance).toBe(target.balance);
});
