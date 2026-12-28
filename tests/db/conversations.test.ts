// Conversations and advances, against a real PostgreSQL server. See postgres.mjs.
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest";
import { ALICE, asUser, BINDU, rpc } from "./postgres.mjs";

type Customer = { id: string; name: string; note: string | null; orders: { id: string; item: string; balancePaise: number }[]; advancePaise: number };
type Open = { id: string; version: number } | null;

let pool: pg.Pool;
beforeAll(() => void (pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: 25 })));
afterAll(() => pool.end());
beforeEach(async () => {
  await call(ALICE, "seed_test_data");
  await call(BINDU, "seed_test_data");
});

const call = (user: string | null, name: string, args?: Record<string, unknown>) => asUser(pool, user, (client) => rpc(client, name, args));
const confirm = (turn: string, user = ALICE) => call(user, "confirm_turn", { p_turn_id: turn });
const correct = (turn: string, user = ALICE) => call(user, "correct_turn", { p_turn_id: turn });
const current = (user = ALICE) => call(user, "open_conversation");
const sql = async (text: string, values: unknown[] = []) => (await pool.query(text, values)).rows;

async function find(name: string, note: string | null = null, user = ALICE): Promise<Customer> {
  const book: Customer[] = await call(user, "payment_book");
  return book.find((c) => c.name === name && c.note === note)!;
}

type Step = { kind?: string; customer: string; order?: string | null; paise?: number | null; rest?: boolean; open?: Open; restart?: boolean };
function propose(step: Step, user = ALICE) {
  return call(user, "propose_step", {
    p_conversation_id: step.open?.id ?? null, p_version: step.open?.version ?? null, p_restart: step.restart ?? false,
    p_input_kind: "typed", p_language: "en", p_input_text: "test",
    p_kind: step.kind ?? "payment", p_customer_id: step.customer, p_order_id: step.order ?? null,
    p_amount_paise: step.paise ?? null, p_rest_as_advance: step.rest ?? false,
  });
}
function ask(open: Open, known: { customer?: string; order?: string; paise?: number; item?: string } = {}, options: unknown[] = [], user = ALICE) {
  return call(user, "ask_question", {
    p_conversation_id: open?.id ?? null, p_version: open?.version ?? null, p_restart: false,
    p_input_kind: "typed", p_language: "en", p_input_text: "test",
    p_kind: "payment", p_customer_id: known.customer ?? null, p_order_id: known.order ?? null, p_item: known.item ?? null,
    p_amount_paise: known.paise ?? null, p_as_advance: false,
    p_question: { ask: "which_customer" }, p_options: options,
  });
}
async function saveAdvance(customer: string, paise: number, user = ALICE) {
  const { card } = await propose({ customer, paise }, user);
  expect((await confirm(card.turnId, user)).result).toBe("confirmed");
  return card.turnId as string;
}
/** Puts the turn outside any conversation, so that two cards can wait at once as in phase 2. */
const detach = (turn: string) => sql("update public.turns set conversation_id = null where id = $1", [turn]).then(() => call(ALICE, "cancel_conversation"));

async function money(user = ALICE) {
  const [row] = await sql(
    `select (select count(*) from public.payments where user_id = $1) as payments,
            (select count(*) from public.payment_allocations where user_id = $1) as allocations,
            (select coalesce(sum(left_paise), 0)::bigint from public.unused_advances where user_id = $1) as advance,
            (select sum(balance_paise)::bigint from public.order_balances where user_id = $1) as owed`,
    [user],
  );
  return row as { payments: number; allocations: number; advance: number; owed: number };
}
const events = async (turn: string) => (await sql("select event from public.ledger_events where turn_id = $1 order by id", [turn])).map((r) => r.event);
const status = async (turn: string) => (await sql("select status, reason from public.turns where id = $1", [turn]))[0];

/** Holds a lock, starts every call, waits until all are blocked inside PostgreSQL, then lets them go. */
async function together<T>(table: "orders" | "customers_payments", id: string, calls: (() => Promise<T>)[]): Promise<T[]> {
  const holder = await pool.connect();
  try {
    await holder.query("begin");
    await holder.query(table === "orders" ? "select 1 from public.orders where id = $1 for update" : "select 1 from public.payments where customer_id = $1 for update", [id]);
    const running = Promise.all(calls.map((start) => start()));
    await expect
      .poll(async () => (await sql("select count(*) as n from pg_stat_activity where wait_event_type = 'Lock' and query like '%public.confirm_turn(%'"))[0].n, { timeout: 5000 })
      .toBe(calls.length);
    await holder.query("commit");
    return await running;
  } finally {
    holder.release();
  }
}

describe("a conversation", () => {
  it("remembers what is known, the question and the choices", async () => {
    const lakshmi = await find("Lakshmi", "Jayanagar");
    const choices = [{ to: { customerId: lakshmi.id }, label: "Lakshmi, Jayanagar" }];
    const asked = await ask(null, { paise: 50_000, item: "churidar" }, choices);
    expect(asked).toMatchObject({ result: "asked", version: 1 });
    expect(await current()).toEqual({
      id: asked.id, version: 1, kind: "payment", customerId: null, orderId: null, item: "churidar",
      amountPaise: 50_000, asAdvance: false, question: { ask: "which_customer" }, options: choices, card: null,
    });
    const next = await propose({ open: asked, customer: lakshmi.id, order: lakshmi.orders[0]!.id, paise: 50_000 });
    expect(next).toMatchObject({ result: "proposed", card: { customerNote: "Jayanagar", amountPaise: 50_000 } });
    expect(await current()).toMatchObject({ id: asked.id, version: 2, question: null, options: [], card: next.card });
    await confirm(next.card.turnId);
    expect(await current()).toBeNull();
  });

  it("refuses an answer to an old question", async () => {
    const first = await ask(null, { paise: 100 });
    await ask(first, { paise: 200 });
    const meena = await find("Meena");
    expect(await ask(first, { paise: 300 })).toEqual({ result: "stale" });
    expect(await propose({ open: first, customer: meena.id, paise: 300 })).toEqual({ result: "stale" });
    expect(await ask(null)).toEqual({ result: "stale" });
    expect(await current()).toMatchObject({ version: 2, amountPaise: 200 });
  });

  it("two first messages at the same moment leave one conversation and one live card", async () => {
    const meena = await find("Meena");
    const results = await Promise.all(Array.from({ length: 8 }, () => propose({ customer: meena.id, order: meena.orders[0]!.id, paise: 100 })));
    expect(results.filter((r) => r.result === "proposed")).toHaveLength(1);
    expect(results.filter((r) => r.result === "stale")).toHaveLength(7);
    expect((await sql("select count(*) as n from public.turns where user_id = $1 and status = 'pending_confirmation'", [ALICE]))[0].n).toBe(1);
  });

  it("a new subject closes the old conversation and its card", async () => {
    const meena = await find("Meena");
    const old = await propose({ customer: meena.id, paise: 100 });
    const next = await propose({ open: await current(), restart: true, customer: meena.id, paise: 200 });
    expect(next.result).toBe("proposed");
    expect((await confirm(old.card.turnId)).result).toBe("not_pending");
    expect(await events(old.card.turnId)).toEqual(["proposed", "replaced"]);
    expect(await sql("select closed_reason from public.conversations where user_id = $1 order by created_at", [ALICE])).toEqual([{ closed_reason: "replaced" }, { closed_reason: null }]);
  });

  it("expires after 30 minutes, and its card can no longer be confirmed", async () => {
    const meena = await find("Meena");
    const { card } = await propose({ customer: meena.id, order: meena.orders[0]!.id, paise: 100 });
    const age = (minutes: number) => sql("update public.conversations set last_activity_at = now() - make_interval(mins => $1) where user_id = $2", [minutes, ALICE]);
    await age(29);
    expect(await current()).not.toBeNull();
    await age(31);
    expect(await current()).toBeNull();
    const before = await money();
    expect(await confirm(card.turnId)).toEqual({ result: "not_pending" });
    expect(await money()).toEqual(before);
    expect(await events(card.turnId)).toEqual(["proposed", "expired"]);

    // An expired conversation does not get in the way of the next one.
    await propose({ customer: meena.id, paise: 100 });
    await age(31);
    expect((await propose({ customer: meena.id, paise: 200 })).result).toBe("proposed");
  });

  it("can be ended by her, together with its card", async () => {
    const { card } = await propose({ customer: (await find("Meena")).id, paise: 100 });
    await call(ALICE, "cancel_conversation");
    expect(await current()).toBeNull();
    expect((await confirm(card.turnId)).result).toBe("not_pending");
    await call(ALICE, "cancel_conversation");
  });
});

describe("correcting a card", () => {
  it("kills the old card, keeps what is known and links to the replacement", async () => {
    const meena = await find("Meena");
    const order = meena.orders[0]!.id;
    const first = await propose({ customer: meena.id, order, paise: 50_000 });
    expect(await correct(first.card.turnId)).toEqual({ result: "cancelled" });
    expect(await status(first.card.turnId)).toEqual({ status: "cancelled", reason: "corrected" });
    const open = await current();
    expect(open).toMatchObject({ customerId: meena.id, orderId: order, amountPaise: 50_000, question: { ask: "change" }, card: null });
    const second = await propose({ open, customer: meena.id, order, paise: 30_000 });
    // A correction without tapping Correct first does the same.
    const third = await propose({ open: await current(), customer: meena.id, order, paise: 20_000 });
    const links = await sql("select id, replaced_by from public.turns where conversation_id = $1", [open.id]);
    expect(links.find((l) => l.id === first.card.turnId).replaced_by).toBe(second.card.turnId);
    expect(links.find((l) => l.id === second.card.turnId).replaced_by).toBe(third.card.turnId);
    const before = await money();
    for (const old of [first, second]) expect((await confirm(old.card.turnId)).result).toBe("not_pending");
    expect(await money()).toEqual(before);
    expect((await confirm(third.card.turnId)).payment).toMatchObject({ amountPaise: 20_000, balancePaise: 30_000 });
  });

  it("looks different from Cancel in the history", async () => {
    const meena = await find("Meena");
    const corrected = await propose({ customer: meena.id, paise: 100 });
    await correct(corrected.card.turnId);
    const cancelled = await propose({ open: await current(), customer: meena.id, paise: 100 });
    await call(ALICE, "cancel_turn", { p_turn_id: cancelled.card.turnId });
    expect(await events(corrected.card.turnId)).toEqual(["proposed", "corrected"]);
    expect(await events(cancelled.card.turnId)).toEqual(["proposed", "cancelled"]);
    expect(await current()).toBeNull();
  });

  it("Confirm and Correct at the same moment cannot both win", async () => {
    const meena = await find("Meena");
    for (let round = 0; round < 10; round++) {
      const { card } = await propose({ customer: meena.id, paise: 100, open: await current() });
      const before = await money();
      const [confirmed, corrected] = await Promise.all([confirm(card.turnId), correct(card.turnId)]);
      const saved = (await money()).payments - before.payments;
      expect([confirmed.result, corrected.result]).toEqual(saved ? ["confirmed", "already_confirmed"] : ["not_pending", "cancelled"]);
    }
  });
});

describe("saving an advance", () => {
  it("is money received that belongs to no order", async () => {
    const meena = await find("Meena");
    const before = await money();
    const { card } = await propose({ customer: meena.id, paise: 100_000 });
    expect(card).toMatchObject({ item: null, amountPaise: 100_000, orderPaise: 0, balanceBeforePaise: null, balanceAfterPaise: null, advanceBeforePaise: 0, advanceAfterPaise: 100_000 });
    expect(await money()).toEqual(before);
    expect((await confirm(card.turnId)).payment).toMatchObject({ kind: "payment", item: null, balancePaise: null, advancePaise: 100_000 });
    expect(await money()).toEqual({ ...before, payments: before.payments + 1, advance: 100_000 });
    expect(await events(card.turnId)).toEqual(["proposed", "confirmed", "payment_saved", "advance_saved"]);
    const today = await call(ALICE, "today_summary");
    // Received, but never quietly taken off what is owed.
    expect(today).toMatchObject({ owedPaise: 810_000, receivedPaise: 100_000, advances: [{ customerName: "Meena", leftPaise: 100_000 }] });
  });

  it("splits a payment above the balance only when she chose that", async () => {
    const meena = await find("Meena");
    const step = { customer: meena.id, order: meena.orders[0]!.id, paise: 70_000 };
    expect(await propose(step)).toEqual({ result: "over_balance", balancePaise: 50_000 });
    expect(await current()).toBeNull();
    const { card } = await propose({ ...step, rest: true });
    expect(card).toMatchObject({ orderPaise: 50_000, balanceAfterPaise: 0, advanceAfterPaise: 20_000 });
    expect((await confirm(card.turnId)).payment).toMatchObject({ amountPaise: 70_000, orderPaise: 50_000, balancePaise: 0, advancePaise: 20_000 });
  });

  it("a normal payment leaves an existing advance alone", async () => {
    const meena = await find("Meena");
    await saveAdvance(meena.id, 20_000);
    const { card } = await propose({ customer: meena.id, order: meena.orders[0]!.id, paise: 10_000 });
    expect(card).toMatchObject({ advanceBeforePaise: 20_000, advanceAfterPaise: 20_000 });
    await confirm(card.turnId);
    expect(await money()).toMatchObject({ advance: 20_000, owed: 800_000 });
  });
});

describe("using an advance", () => {
  it("in parts for the same order, without counting as money received", async () => {
    const meena = await find("Meena");
    const order = meena.orders[0]!.id;
    await saveAdvance(meena.id, 100_000);
    const start = await money();
    for (const [paise, balance, left] of [[30_000, 20_000, 70_000], [20_000, 0, 50_000]] as const) {
      const { card } = await propose({ kind: "use_advance", customer: meena.id, order, paise });
      expect(card).toMatchObject({ kind: "use_advance", balanceAfterPaise: balance, advanceAfterPaise: left });
      expect((await confirm(card.turnId)).payment).toMatchObject({ paymentId: null, amountPaise: paise, balancePaise: balance, advancePaise: left });
      expect(await events(card.turnId)).toEqual(["proposed", "confirmed", "advance_used"]);
    }
    expect(await money()).toEqual({ payments: start.payments, allocations: start.allocations + 2, advance: 50_000, owed: start.owed - 50_000 });
    expect(await call(ALICE, "today_summary")).toMatchObject({ receivedPaise: 100_000 });
  });

  it("takes the oldest advance first, over several payments", async () => {
    const lakshmi = await find("Lakshmi", "Gandhi Nagar");
    const newer = await saveAdvance(lakshmi.id, 30_000);
    const older = await saveAdvance(lakshmi.id, 20_000);
    await sql("update public.payments set received_at = now() - interval '2 days' where turn_id = $1", [older]);
    const { card } = await propose({ kind: "use_advance", customer: lakshmi.id, order: lakshmi.orders[0]!.id, paise: 25_000 });
    await confirm(card.turnId);
    const rows = await sql("select p.turn_id as source, a.amount_paise from public.payment_allocations a join public.payments p on p.id = a.payment_id where a.turn_id = $1 order by a.amount_paise desc", [card.turnId]);
    expect(rows).toEqual([{ source: older, amount_paise: 20_000 }, { source: newer, amount_paise: 5_000 }]);
  });

  it("without an amount proposes the most that can be used", async () => {
    const meena = await find("Meena");
    const step = { kind: "use_advance", customer: meena.id, order: meena.orders[0]!.id };
    expect(await propose(step)).toEqual({ result: "over_available", availablePaise: 0 });
    await saveAdvance(meena.id, 100_000);
    expect((await propose(step)).card.amountPaise).toBe(50_000);
  });

  it("refuses more than the advance, and more than the balance", async () => {
    const meena = await find("Meena");
    const step = { kind: "use_advance", customer: meena.id, order: meena.orders[0]!.id };
    await saveAdvance(meena.id, 20_000);
    expect(await propose({ ...step, paise: 20_001 })).toEqual({ result: "over_available", availablePaise: 20_000 });
    await saveAdvance(meena.id, 90_000);
    expect(await propose({ ...step, paise: 50_001 })).toEqual({ result: "over_available", availablePaise: 50_000 });
    expect((await propose({ ...step, order: null, paise: 100 })).result).toBe("not_found");
  });

  it("checks again when she confirms, and keeps the conversation open", async () => {
    const meena = await find("Meena");
    const order = meena.orders[0]!.id;
    await saveAdvance(meena.id, 40_000);
    const old = await propose({ kind: "use_advance", customer: meena.id, order, paise: 30_000 });
    await detach(old.card.turnId);
    const late = await propose({ kind: "use_advance", customer: meena.id, order, paise: 30_000 });
    await confirm(old.card.turnId);
    const before = await money();
    expect(await confirm(late.card.turnId)).toEqual({ result: "over_available", availablePaise: 10_000 });
    expect(await money()).toEqual(before);
    expect(await current()).toMatchObject({ question: { ask: "change" }, card: null });
  });
});

describe("at the same moment", () => {
  it.each(["payment", "use_advance"])("ten confirmations of one %s happen once", async (kind) => {
    const meena = await find("Meena");
    const order = meena.orders[0]!.id;
    await saveAdvance(meena.id, 40_000);
    const before = await money();
    const { card } = await propose({ kind, customer: meena.id, order, paise: 30_000 });
    const results = await together("orders", order, Array.from({ length: 10 }, () => () => confirm(card.turnId)));
    expect(results.filter((r) => r.result === "confirmed")).toHaveLength(1);
    expect(results.filter((r) => r.result === "already_confirmed")).toHaveLength(9);
    const after = await money();
    expect(after.allocations).toBe(before.allocations + 1);
    expect(after.owed).toBe(before.owed - 30_000);
  });

  it("two orders cannot both use the same advance", async () => {
    const fatima = await find("Fatima");
    await saveAdvance(fatima.id, 50_000);
    const cards: string[] = [];
    for (const order of fatima.orders) {
      const { card } = await propose({ kind: "use_advance", customer: fatima.id, order: order.id, paise: 40_000 });
      await detach(card.turnId);
      cards.push(card.turnId);
    }
    const results = await together("customers_payments", fatima.id, cards.map((turn) => () => confirm(turn)));
    expect(results.map((r) => r.result).toSorted()).toEqual(["confirmed", "over_available"]);
    expect(await money()).toMatchObject({ advance: 10_000, owed: 810_000 - 40_000 });
  });

  it("a payment and an advance cannot both fill the same balance", async () => {
    const meena = await find("Meena");
    const order = meena.orders[0]!.id;
    await saveAdvance(meena.id, 40_000);
    const cards: string[] = [];
    for (const kind of ["payment", "use_advance"]) {
      const { card } = await propose({ kind, customer: meena.id, order, paise: 40_000 });
      await detach(card.turnId);
      cards.push(card.turnId);
    }
    const results = await together("orders", order, cards.map((turn) => () => confirm(turn)));
    expect(results.filter((r) => r.result === "confirmed")).toHaveLength(1);
    expect(results.filter((r) => r.result.startsWith("over_"))).toHaveLength(1);
    expect((await money()).owed).toBe(770_000);
  });

  it("resets, payments and advances in any order never deadlock", async () => {
    for (let round = 0; round < 8; round++) {
      await call(ALICE, "seed_test_data");
      const meena = await find("Meena");
      const order = meena.orders[0]!.id;
      await saveAdvance(meena.id, 40_000);
      const cards: string[] = [];
      for (const kind of ["payment", "use_advance"]) {
        const { card } = await propose({ kind, customer: meena.id, order, paise: 10_000 });
        await detach(card.turnId);
        cards.push(card.turnId);
      }
      await Promise.all([...cards.map((turn) => confirm(turn)), call(ALICE, "seed_test_data"), call(ALICE, "cancel_conversation")]);
    }
    expect(await money()).toMatchObject({ owed: 810_000, advance: 0 });
  });
});

describe("a failure halfway", () => {
  it.each([
    ["payments", "payment"],
    ["payment_allocations", "payment"],
    ["payment_allocations", "use_advance"],
    ["ledger_events", "payment"],
    ["ledger_events", "use_advance"],
  ])("writing %s during a %s leaves nothing behind, and she can confirm again", async (table, kind) => {
    const meena = await find("Meena");
    await saveAdvance(meena.id, 40_000);
    const { card } = await propose({ kind, customer: meena.id, order: meena.orders[0]!.id, paise: 30_000 });
    const before = [await money(), await events(card.turnId), await current()];
    // After the row, so earlier writes of the same confirmation have already happened.
    await pool.query(`create function public.test_break() returns trigger language plpgsql as $$ begin raise exception 'broken on purpose'; end $$;
      create trigger test_break after insert on public.${table} for each row execute function public.test_break()`);
    try {
      await expect(confirm(card.turnId)).rejects.toThrow("broken on purpose");
    } finally {
      await pool.query(`drop trigger test_break on public.${table}; drop function public.test_break()`);
    }
    expect([await money(), await events(card.turnId), await current()]).toEqual(before);
    expect((await confirm(card.turnId)).result).toBe("confirmed");
  });
});

describe("the tables themselves", () => {
  const allocate = (turn: string, order: string, paise: number) =>
    sql("insert into public.payment_allocations (user_id, customer_id, payment_id, order_id, turn_id, amount_paise) select user_id, customer_id, id, $2, turn_id, $3 from public.payments where turn_id = $1", [turn, order, paise]);

  it("refuse allocations above the payment or above the order", async () => {
    const meena = await find("Meena");
    const order = meena.orders[0]!.id;
    const small = await saveAdvance(meena.id, 10_000);
    const big = await saveAdvance(meena.id, 200_000);
    await expect(allocate(small, order, 10_001)).rejects.toMatchObject({ code: "23514", message: "allocations are more than the payment" });
    await expect(allocate(big, order, 50_001)).rejects.toMatchObject({ code: "23514", message: "allocations are more than the order" });
    await allocate(small, order, 4_000);
    await expect(allocate(small, order, 4_000)).rejects.toMatchObject({ code: "23505" });
    await expect(sql("update public.payment_allocations set amount_paise = 10001 where turn_id = $1", [small])).rejects.toMatchObject({ code: "23514" });
  });

  it("refuse a confirmed turn whose parts do not fit", async () => {
    const { card } = await propose({ customer: (await find("Meena")).id, paise: 100 });
    for (const change of ["order_paise = null", "order_paise = 50", "order_paise = 101", "amount_paise = null", "kind = 'use_advance'"]) {
      await expect(sql(`update public.turns set ${change} where id = $1`, [card.turnId])).rejects.toMatchObject({ code: "23514" });
    }
  });

  it("keep a history that nobody can change", async () => {
    await saveAdvance((await find("Meena")).id, 100);
    await expect(sql("update public.ledger_events set amount_paise = 1")).rejects.toThrow("history cannot be changed");
    await expect(sql("delete from public.ledger_events")).rejects.toThrow("history cannot be changed");
  });

  it("trace every rupee to a turn she confirmed", async () => {
    const meena = await find("Meena");
    const order = meena.orders[0]!.id;
    await saveAdvance(meena.id, 40_000);
    await confirm((await propose({ customer: meena.id, order, paise: 10_000 })).card.turnId);
    await confirm((await propose({ kind: "use_advance", customer: meena.id, order, paise: 30_000 })).card.turnId);
    const strays = await sql(`
      select t.id from public.payments p join public.turns t on t.id = p.turn_id where t.status <> 'confirmed'
      union all select t.id from public.payment_allocations a join public.turns t on t.id = a.turn_id where t.status <> 'confirmed'
      union all select t.id from public.turns t where t.status = 'confirmed' and t.order_paise <> (select coalesce(sum(amount_paise), 0) from public.payment_allocations where turn_id = t.id)`);
    expect(strays).toEqual([]);
  });
});

describe("another user", () => {
  it("cannot see, answer, correct or use anything of hers", async () => {
    const theirs = await find("Meena", null, BINDU);
    const mine = await find("Meena");
    await saveAdvance(theirs.id, 40_000, BINDU);
    const { card } = await propose({ customer: theirs.id, paise: 100 }, BINDU);
    const open = await current(BINDU);
    const before = [await money(ALICE), await money(BINDU), open];

    expect(await current(ALICE)).toBeNull();
    expect(await call(ALICE, "turn_card", { p_turn_id: card.turnId })).toBeNull();
    expect(await call(ALICE, "saved_payment", { p_turn_id: card.turnId })).toBeNull();
    expect(await confirm(card.turnId)).toEqual({ result: "not_found" });
    expect(await correct(card.turnId)).toEqual({ result: "not_found" });
    expect(await propose({ open, customer: mine.id, paise: 100 })).toEqual({ result: "stale" });
    expect(await propose({ customer: theirs.id, paise: 100 })).toEqual({ result: "not_found" });
    expect(await propose({ kind: "use_advance", customer: theirs.id, order: theirs.orders[0]!.id })).toEqual({ result: "not_found" });
    expect(await propose({ customer: mine.id, order: theirs.orders[0]!.id, paise: 100 })).toEqual({ result: "not_found" });
    await expect(ask(null, { customer: theirs.id })).rejects.toMatchObject({ code: "23503" });
    await call(ALICE, "cancel_conversation");
    expect([await money(ALICE), await money(BINDU), await current(BINDU)]).toEqual(before);

    for (const table of ["conversations", "ledger_events", "unused_advances"]) {
      expect((await asUser(pool, ALICE, (c) => c.query(`select 1 from public.${table}`))).rows).toEqual([]);
      await expect(asUser(pool, null, (c) => c.query(`select 1 from public.${table}`))).rejects.toMatchObject({ code: "42501" });
    }
  });

  it("cannot write to the new tables or reach the private helpers", async () => {
    await propose({ customer: (await find("Meena")).id, paise: 100 });
    for (const text of [
      "update public.conversations set amount_paise = 1",
      "delete from public.ledger_events",
      `insert into public.conversations (user_id, language) values ('${ALICE}', 'en')`,
      "select private.close_conversation(gen_random_uuid(), 'cancelled')",
    ]) {
      await expect(asUser(pool, ALICE, (c) => c.query(text))).rejects.toMatchObject({ code: "42501" });
    }
  });
});

describe("the migration", () => {
  it("keeps every phase 2 record, and money adds up as before", async () => {
    const file = (path: string) => readFile(new URL(path, import.meta.url), "utf8");
    await pool.query("drop database if exists upgrade");
    await pool.query("create database upgrade");
    const old = new pg.Pool({ connectionString: inject("databaseUrl").replace(/\/postgres$/, "/upgrade"), max: 2 });
    try {
      // The roles belong to the whole server and exist already.
      await old.query((await file("./supabase-stub.sql")).replace(/^create role .*$/gm, ""));
      await old.query(await file("../../supabase/migrations/20261227120000_payment_journey.sql"));
      await old.query("insert into auth.users (id) values ($1)", [ALICE]);
      const run = (name: string, args?: Record<string, unknown>) => asUser(old, ALICE, (c) => rpc(c, name, args));
      await run("reset_demo");
      const meena = ((await run("payment_book")) as Customer[]).find((c) => c.name === "Meena")!;
      const card = (paise: number) => run("propose_payment", { p_input_kind: "typed", p_language: "en", p_input_text: "x", p_customer_id: meena.id, p_order_id: meena.orders[0]!.id, p_amount_paise: paise });
      const [saved, waiting] = [await card(20_000), await card(10_000)];
      const receipt = await run("confirm_turn", { p_turn_id: saved.turnId });
      const today = await run("today_summary");
      const rows = async () => (await old.query("select p.id, p.turn_id, p.amount_paise, p.received_at, a.order_id, a.amount_paise as part from public.payments p join public.payment_allocations a on a.payment_id = p.id order by p.id")).rows;
      const before = await rows();

      await old.query(await file("../../supabase/migrations/20261227180000_conversations_and_advances.sql"));
      expect(await rows()).toEqual(before);
      expect(await run("today_summary")).toEqual({ ...today, advances: [] });
      expect(await run("confirm_turn", { p_turn_id: saved.turnId })).toMatchObject({ result: "already_confirmed", payment: receipt.payment });
      // A card from before the update still works, once.
      expect(await run("confirm_turn", { p_turn_id: waiting.turnId })).toMatchObject({ result: "confirmed", payment: { balancePaise: 20_000 } });
      expect((await old.query("select count(*) as n from public.payment_allocations a join public.payments p on p.id = a.payment_id where a.turn_id <> p.turn_id")).rows[0].n).toBe(0);
      // The phase 5 file changes no record. The reset then waits until the owner names the demo user.
      const all = await rows();
      await old.query(await file("../../supabase/migrations/20261228090000_demo_reset_guard.sql"));
      expect(await rows()).toEqual(all);
      await expect(run("reset_demo")).rejects.toThrow("not a demo user");
      expect(await rows()).toEqual(all);
      await old.query("insert into private.demo_users (user_id) values ($1)", [ALICE]);
      await run("reset_demo");
      expect(await run("today_summary")).toMatchObject({ owedPaise: 810_000, receivedPaise: 0 });
      // Deleting the user in Supabase still works.
      await old.query("delete from auth.users");
      expect((await old.query("select count(*) as n from public.ledger_events")).rows[0].n).toBe(0);
    } finally {
      await old.end();
      await pool.query("drop database upgrade");
    }
  });
});
