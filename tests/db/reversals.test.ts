// Taking back something she confirmed, against a real PostgreSQL server. See postgres.mjs.
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest";
import { ALICE, asUser, BINDU, rpc } from "./postgres.mjs";

type Customer = { id: string; name: string; note: string | null; orders: { id: string; item: string; balancePaise: number }[]; advancePaise: number };
type Entry = { turnId: string; balanceBeforePaise: number | null; advanceBeforePaise: number; advanceInUse: boolean; reversed: { reason: string } | null };

let pool: pg.Pool;
beforeAll(() => void (pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: 25 })));
afterAll(() => pool.end());
beforeEach(async () => {
  await call(ALICE, "seed_test_data");
  await call(BINDU, "seed_test_data");
});

const call = (user: string | null, name: string, args?: Record<string, unknown>) => asUser(pool, user, (client) => rpc(client, name, args));
const sql = async (text: string, values: unknown[] = []) => (await pool.query(text, values)).rows;
const entry = (turn: string, user = ALICE): Promise<Entry> => call(user, "saved_entry", { p_turn_id: turn });
const confirm = (turn: string) => call(ALICE, "confirm_turn", { p_turn_id: turn });

async function find(name: string, note: string | null = null): Promise<Customer> {
  return ((await call(ALICE, "payment_book")) as Customer[]).find((c) => c.name === name && c.note === note)!;
}
async function propose(customer: string, order: string | null, paise: number, kind = "payment", rest = false): Promise<string> {
  await call(ALICE, "cancel_conversation");
  const reply = await call(ALICE, "propose_step", {
    p_conversation_id: null, p_version: null, p_restart: false, p_input_kind: "typed", p_language: "en", p_input_text: "test",
    p_kind: kind, p_customer_id: customer, p_order_id: order, p_amount_paise: paise, p_rest_as_advance: rest,
  });
  return reply.card.turnId;
}
async function save(...step: Parameters<typeof propose>): Promise<string> {
  const turn = await propose(...step);
  expect((await confirm(turn)).result).toBe("confirmed");
  return turn;
}
/** Takes it back with the figures of `seen`, or with those of right now. */
async function reverse(turn: string, { user = ALICE, reason = "mistake", seen }: { user?: string; reason?: string | null; seen?: Entry } = {}) {
  const now = seen ?? (await entry(turn));
  return call(user, "reverse_turn", { p_turn_id: turn, p_reason: reason, p_balance_paise: now?.balanceBeforePaise ?? null, p_advance_paise: now?.advanceBeforePaise ?? 0 });
}
async function money(user = ALICE) {
  const [row] = await sql(
    `select (select coalesce(sum(left_paise), 0)::bigint from public.unused_advances where user_id = $1) as advance,
            (select sum(balance_paise)::bigint from public.order_balances where user_id = $1) as owed,
            (select coalesce(sum(amount_paise), 0)::bigint from public.payments where user_id = $1 and voided_at is null) as received`,
    [user],
  );
  return row as { advance: number; owed: number; received: number };
}
const rowCount = async () => (await sql("select (select count(*) from public.payments) + (select count(*) from public.payment_allocations) + (select count(*) from public.turns) as n"))[0].n as number;
const events = async (turn: string) => sql("select event, reason, amount_paise from public.ledger_events where turn_id = $1 order by id", [turn]);

describe("taking back a payment", () => {
  it.each(["wrong_amount", "wrong_customer", "wrong_order", "duplicate", "mistake"])("restores the balance and keeps the original (%s)", async (reason) => {
    const meena = await find("Meena");
    const start = await money();
    const turn = await save(meena.id, meena.orders[0]!.id, 20_000);
    const rows = await rowCount();
    expect(await entry(turn)).toMatchObject({ balanceBeforePaise: 30_000, balanceAfterPaise: 50_000, advanceInUse: false, reversed: null });

    expect(await reverse(turn, { reason })).toMatchObject({ result: "reversed", entry: { amountPaise: 20_000, reversed: { reason } } });
    expect(await money()).toEqual(start);
    // Nothing was deleted: the same rows are there, and the history has one line more.
    expect(await rowCount()).toBe(rows);
    expect((await events(turn)).map((e) => e.event)).toEqual(["proposed", "confirmed", "payment_saved", "reversed"]);
    expect((await events(turn)).at(-1)).toEqual({ event: "reversed", reason, amount_paise: 20_000 });
    expect((await sql("select amount_paise, voided_at is not null as voided from public.payments where turn_id = $1", [turn]))[0]).toEqual({ amount_paise: 20_000, voided: true });
    expect(await call(ALICE, "today_summary")).toMatchObject({ owedPaise: 810_000, receivedPaise: 0 });
  });

  it("then the right one can be saved, up to the full balance again", async () => {
    const meena = await find("Meena");
    await reverse(await save(meena.id, meena.orders[0]!.id, 50_000), { reason: "wrong_amount" });
    await save(meena.id, meena.orders[0]!.id, 50_000);
    expect((await find("Meena")).orders).toEqual([]);
  });

  it("takes back both parts of a payment that was split", async () => {
    const meena = await find("Meena");
    const start = await money();
    const turn = await save(meena.id, meena.orders[0]!.id, 70_000, "payment", true);
    expect(await entry(turn)).toMatchObject({ balanceBeforePaise: 0, balanceAfterPaise: 50_000, advanceBeforePaise: 20_000, advanceAfterPaise: 0 });
    expect((await reverse(turn)).result).toBe("reversed");
    expect(await money()).toEqual(start);
  });

  it("a taken-back card cannot be confirmed, corrected or cancelled into life again", async () => {
    const meena = await find("Meena");
    const turn = await save(meena.id, meena.orders[0]!.id, 20_000);
    await reverse(turn);
    const after = await money();
    expect(await confirm(turn)).toEqual({ result: "not_pending" });
    for (const name of ["correct_turn", "cancel_turn"]) await call(ALICE, name, { p_turn_id: turn });
    expect((await sql("select status from public.turns where id = $1", [turn]))[0].status).toBe("reversed");
    expect(await money()).toEqual(after);
  });
});

describe("advances", () => {
  it("an unused advance can be taken back", async () => {
    const meena = await find("Meena");
    const start = await money();
    const turn = await save(meena.id, null, 40_000);
    expect(await entry(turn)).toMatchObject({ balanceBeforePaise: null, balanceAfterPaise: null, advanceBeforePaise: 40_000, advanceAfterPaise: 0 });
    expect((await reverse(turn)).result).toBe("reversed");
    expect(await money()).toEqual(start);
  });

  it("an advance that was used is refused until that use is taken back", async () => {
    const meena = await find("Meena");
    const order = meena.orders[0]!.id;
    const start = await money();
    const advance = await save(meena.id, null, 40_000);
    const use = await save(meena.id, order, 30_000, "use_advance");
    const between = await money();
    expect(await reverse(advance)).toMatchObject({ result: "advance_in_use" });
    expect(await money()).toEqual(between);

    expect(await entry(use)).toMatchObject({ balanceBeforePaise: 20_000, balanceAfterPaise: 50_000, advanceBeforePaise: 10_000, advanceAfterPaise: 40_000 });
    expect((await reverse(use, { reason: "wrong_order" })).result).toBe("reversed");
    // The money is an advance again, and was received only once.
    expect(await money()).toEqual({ ...start, advance: 40_000, received: start.received + 40_000 });
    expect((await reverse(advance)).result).toBe("reversed");
    expect(await money()).toEqual(start);
  });

  it("a use that came from several payments goes back to each of them", async () => {
    const lakshmi = await find("Lakshmi", "Gandhi Nagar");
    await save(lakshmi.id, null, 20_000);
    await save(lakshmi.id, null, 30_000);
    const before = await sql("select payment_id, left_paise from public.unused_advances order by payment_id");
    const use = await save(lakshmi.id, lakshmi.orders[0]!.id, 45_000, "use_advance");
    await reverse(use);
    expect(await sql("select payment_id, left_paise from public.unused_advances order by payment_id")).toEqual(before);
    // And it can be used again.
    await save(lakshmi.id, lakshmi.orders[0]!.id, 50_000, "use_advance");
    expect(await money()).toMatchObject({ advance: 0 });
  });
});

describe("refusals", () => {
  it("compares the figures she saw, and gives the new ones", async () => {
    const meena = await find("Meena");
    const turn = await save(meena.id, meena.orders[0]!.id, 10_000);
    const seen = await entry(turn);
    await save(meena.id, meena.orders[0]!.id, 5_000);
    const before = await money();
    expect(await reverse(turn, { seen })).toMatchObject({ result: "stale", entry: { balanceBeforePaise: 35_000, balanceAfterPaise: 45_000 } });
    expect(await reverse(turn, { seen: { ...seen, balanceBeforePaise: null } })).toMatchObject({ result: "stale" });
    expect(await money()).toEqual(before);
  });

  it("needs one of the known reasons", async () => {
    const meena = await find("Meena");
    const turn = await save(meena.id, meena.orders[0]!.id, 10_000);
    for (const reason of [null, "", "because"]) await expect(reverse(turn, { reason })).rejects.toMatchObject({ code: "22023" });
    expect((await entry(turn)).reversed).toBeNull();
  });

  it("another user, a signed-out caller, an open card and the demo data", async () => {
    const meena = await find("Meena");
    const turn = await save(meena.id, meena.orders[0]!.id, 10_000);
    const before = await money();
    const seen = await entry(turn);
    expect(await entry(turn, BINDU)).toBeNull();
    expect(await call(BINDU, "recent_entries")).toEqual([]);
    expect(await reverse(turn, { user: BINDU, seen })).toEqual({ result: "not_found" });
    for (const [name, args] of [["recent_entries"], ["saved_entry", { p_turn_id: turn }], ["reverse_turn", { p_turn_id: turn, p_reason: "mistake", p_balance_paise: 1, p_advance_paise: 0 }]] as const) {
      await expect(call(null, name, args)).rejects.toMatchObject({ code: "42501" });
    }
    expect(await reverse(await propose(meena.id, meena.orders[0]!.id, 100), { seen })).toEqual({ result: "not_found" });
    const [seeded] = await sql("select id from public.turns where user_id = $1 and input_text = 'Demo data' limit 1", [ALICE]);
    expect(await reverse(seeded.id, { seen })).toEqual({ result: "not_found" });
    expect(await money()).toEqual(before);
  });

  it("nobody can mark, unmark or add a reversal past the function", async () => {
    const meena = await find("Meena");
    const turn = await save(meena.id, meena.orders[0]!.id, 10_000);
    await reverse(turn);
    for (const text of ["update public.payments set voided_at = null", "update public.payment_allocations set voided_at = null", "update public.turns set status = 'confirmed'", "delete from public.ledger_events"]) {
      await expect(asUser(pool, ALICE, (client) => client.query(text))).rejects.toMatchObject({ code: "42501" });
    }
    await expect(sql("insert into public.ledger_events (user_id, event, turn_id, amount_paise, reason) values ($1, 'reversed', $2, 1, 'mistake')", [ALICE, turn])).rejects.toMatchObject({ code: "23505" });
    await expect(sql("insert into public.ledger_events (user_id, event, turn_id, amount_paise) values ($1, 'reversed', $2, 1)", [ALICE, turn])).rejects.toMatchObject({ code: "23514" });
  });
});

describe("at the same moment", () => {
  /** Holds the order, starts every call, waits until all are blocked inside PostgreSQL, then lets them go. */
  async function together<T>(order: string, calls: (() => Promise<T>)[]): Promise<T[]> {
    const holder = await pool.connect();
    try {
      await holder.query("begin");
      await holder.query("select 1 from public.orders where id = $1 for update", [order]);
      const running = Promise.all(calls.map((start) => start()));
      await expect
        .poll(async () => (await sql("select count(*) as n from pg_stat_activity where wait_event_type = 'Lock' and query like '%public.%_turn(%'"))[0].n, { timeout: 5000 })
        .toBe(calls.length);
      await holder.query("commit");
      return await running;
    } finally {
      holder.release();
    }
  }

  it("ten attempts take it back once", async () => {
    const meena = await find("Meena");
    const start = await money();
    const turn = await save(meena.id, meena.orders[0]!.id, 20_000);
    const seen = await entry(turn);
    const replies = await together(meena.orders[0]!.id, Array.from({ length: 10 }, () => () => reverse(turn, { seen })));
    expect(replies.filter((r) => r.result === "reversed")).toHaveLength(1);
    expect(replies.filter((r) => r.result === "already_reversed")).toHaveLength(9);
    expect((await events(turn)).filter((e) => e.event === "reversed")).toHaveLength(1);
    expect(await money()).toEqual(start);
  });

  it("taking back and a new payment for the same order end with a right balance", async () => {
    const meena = await find("Meena");
    const order = meena.orders[0]!.id;
    const old = await save(meena.id, order, 20_000);
    const seen = await entry(old);
    const next = await propose(meena.id, order, 30_000);
    const [back, saved] = await together(order, [() => reverse(old, { seen }), () => confirm(next)]);
    expect(saved.result).toBe("confirmed");
    // Whoever came second saw the other. Either it was taken back, or she is shown the new figures.
    expect(["reversed", "stale"]).toContain(back.result);
    expect((await find("Meena")).orders[0]?.balancePaise ?? 0).toBe(back.result === "reversed" ? 20_000 : 0);
  });

  it("with confirmations, uses of an advance and a reset, in any order, it never deadlocks", async () => {
    for (let round = 0; round < 8; round++) {
      await call(ALICE, "seed_test_data");
      const meena = await find("Meena");
      const order = meena.orders[0]!.id;
      const advance = await save(meena.id, null, 40_000);
      const payment = await save(meena.id, order, 10_000);
      const use = await save(meena.id, order, 10_000, "use_advance");
      const seen = await Promise.all([advance, payment, use].map((turn) => entry(turn)));
      const next = await propose(meena.id, order, 10_000, round % 2 ? "payment" : "use_advance");
      await Promise.all([
        ...[advance, payment, use].map((turn, i) => reverse(turn, { seen: seen[i] })),
        confirm(next),
        ...(round % 4 === 3 ? [call(ALICE, "seed_test_data")] : []),
      ]);
      const [bad] = await sql("select count(*) as n from public.order_balances where balance_paise < 0 or balance_paise > total_paise");
      expect(bad.n).toBe(0);
    }
  });
});

describe("a failure halfway", () => {
  it.each(["ledger_events", "payment_allocations", "payments", "turns"])("writing %s leaves everything as it was", async (table) => {
    const meena = await find("Meena");
    const turn = await save(meena.id, meena.orders[0]!.id, 20_000);
    const before = [await money(), await events(turn), await entry(turn)];
    await pool.query(`create function public.test_break() returns trigger language plpgsql as $$ begin raise exception 'broken on purpose'; end $$;
      create trigger test_break after ${table === "ledger_events" ? "insert" : "update"} on public.${table} for each row execute function public.test_break()`);
    try {
      await expect(reverse(turn)).rejects.toThrow("broken on purpose");
    } finally {
      await pool.query(`drop trigger test_break on public.${table}; drop function public.test_break()`);
    }
    expect([await money(), await events(turn), await entry(turn)]).toEqual(before);
    expect((await reverse(turn)).result).toBe("reversed");
  });
});

it("the list is newest first, holds 20, and has nothing from the demo data", async () => {
  expect(await call(ALICE, "recent_entries")).toEqual([]);
  const meena = await find("Meena");
  const turns: string[] = [];
  for (let i = 0; i < 22; i++) turns.push(await save(meena.id, null, 100));
  expect(((await call(ALICE, "recent_entries")) as Entry[]).map((e) => e.turnId)).toEqual(turns.toReversed().slice(0, 20));
});

it("the migration changes no figure and no record", async () => {
  const file = (name: string) => readFile(new URL(name, import.meta.url), "utf8");
  const migration = (name: string) => file(`../../supabase/migrations/${name}`);
  await pool.query("drop database if exists upgrade6");
  await pool.query("create database upgrade6");
  const old = new pg.Pool({ connectionString: inject("databaseUrl").replace(/\/postgres$/, "/upgrade6"), max: 2 });
  try {
    await old.query((await file("./supabase-stub.sql")).replace(/^create role .*$/gm, ""));
    for (const name of ["20261227120000_payment_journey.sql", "20261227180000_conversations_and_advances.sql", "20261228090000_demo_reset_guard.sql"]) await old.query(await migration(name));
    await old.query("insert into auth.users (id) values ($1)", [ALICE]);
    await old.query("insert into private.demo_users (user_id) values ($1)", [ALICE]);
    const run = (name: string, args?: Record<string, unknown>) => asUser(old, ALICE, (c) => rpc(c, name, args));
    await run("reset_demo");
    const meena = ((await run("payment_book")) as Customer[]).find((c) => c.name === "Meena")!;
    const step = (order: string | null, paise: number, kind: string) =>
      run("propose_step", { p_conversation_id: null, p_version: null, p_restart: false, p_input_kind: "typed", p_language: "en", p_input_text: "x", p_kind: kind, p_customer_id: meena.id, p_order_id: order, p_amount_paise: paise, p_rest_as_advance: false });
    for (const [order, paise, kind] of [[null, 40_000, "payment"], [meena.orders[0]!.id, 10_000, "use_advance"]] as const) await run("confirm_turn", { p_turn_id: (await step(order, paise, kind)).card.turnId });
    const state = async () => [await run("payment_book"), await run("today_summary"), (await old.query("select id, turn_id, amount_paise, voided_at from public.payments order by id")).rows, (await old.query("select id, event, turn_id, amount_paise from public.ledger_events order by id")).rows];
    const before = await state();
    await old.query(await migration("20261228150000_reversals.sql"));
    expect(await state()).toEqual(before);
    // What was saved before the update can be taken back too.
    const [use] = (await run("recent_entries")) as Entry[];
    expect((await run("reverse_turn", { p_turn_id: use!.turnId, p_reason: "wrong_order", p_balance_paise: use!.balanceBeforePaise, p_advance_paise: use!.advanceBeforePaise })).result).toBe("reversed");
    await run("reset_demo");
    expect(await run("today_summary")).toMatchObject({ owedPaise: 810_000, advances: [] });
  } finally {
    await old.end();
    await pool.query("drop database upgrade6");
  }
});
