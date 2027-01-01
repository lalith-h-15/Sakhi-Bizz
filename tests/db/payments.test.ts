// These run against a real PostgreSQL server. See postgres.mjs.
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest";
import { ALICE, asUser, BINDU, rpc } from "./postgres.mjs";

type Order = { id: string; item: string; balancePaise: number };
type Customer = { id: string; name: string; note: string | null; aliases: string[]; orders: Order[] };

let pool: pg.Pool;
beforeAll(async () => {
  pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: 25 });
  console.info((await pool.query("select version()")).rows[0].version);
});
afterAll(() => pool.end());
beforeEach(async () => {
  await call(ALICE, "seed_test_data");
  await call(BINDU, "seed_test_data");
});

const call = (user: string | null, name: string, args?: Record<string, unknown>) =>
  asUser(pool, user, (client) => rpc(client, name, args));
const confirm = (user: string, turn: string) => call(user, "confirm_turn", { p_turn_id: turn });

async function find(user: string, name: string, note: string | null = null) {
  const book: Customer[] = await call(user, "payment_book");
  const customer = book.find((c) => c.name === name && c.note === note)!;
  return { customer: customer.id, order: customer.orders[0]?.id ?? "", balance: customer.orders[0]?.balancePaise ?? 0 };
}

function propose(user: string, target: { customer: string; order: string }, paise: number) {
  return call(user, "propose_payment", {
    p_input_kind: "typed",
    p_language: "en",
    p_input_text: "test",
    p_customer_id: target.customer,
    p_order_id: target.order,
    p_amount_paise: paise,
  });
}

/** Everything financial that Alice has, to prove that nothing changed. */
async function money(user = ALICE) {
  const { rows } = await pool.query(
    `select (select count(*) from public.payments where user_id = $1) as payments,
            (select count(*) from public.payment_allocations where user_id = $1) as allocations,
            (select sum(balance_paise)::bigint from public.order_balances where user_id = $1) as owed`,
    [user],
  );
  return rows[0];
}

const status = async (turn: string) => (await pool.query("select status from public.turns where id = $1", [turn])).rows[0].status;

/**
 * Holds a lock on the order, starts every call, waits until all of them are
 * really blocked inside PostgreSQL, then lets them go at the same moment.
 */
async function together<T>(order: string, calls: (() => Promise<T>)[]): Promise<T[]> {
  const holder = await pool.connect();
  try {
    await holder.query("begin");
    await holder.query("select 1 from public.orders where id = $1 for update", [order]);
    const running = Promise.all(calls.map((start) => start()));
    await expect
      .poll(async () => {
        const { rows } = await pool.query(
          "select count(*) as waiting from pg_stat_activity where wait_event_type = 'Lock' and query like '%public.%_turn(%'",
        );
        return rows[0].waiting;
      }, { timeout: 5000 })
      .toBe(calls.length);
    await holder.query("commit");
    return await running;
  } finally {
    holder.release();
  }
}

describe("confirming a payment", () => {
  it("saves a partial payment and lowers the balance", async () => {
    const meena = await find(ALICE, "Meena");
    expect(meena.balance).toBe(50_000);
    const before = await money();

    const card = await propose(ALICE, meena, 20_000);
    expect(card).toMatchObject({ result: "proposed", customerName: "Meena", item: "Blouse", amountPaise: 20_000, balanceBeforePaise: 50_000, balanceAfterPaise: 30_000 });
    expect(await money()).toEqual(before);

    expect(await confirm(ALICE, card.turnId)).toMatchObject({ result: "confirmed", payment: { amountPaise: 20_000, balancePaise: 30_000 } });
    expect(await money()).toEqual({ payments: before.payments + 1, allocations: before.allocations + 1, owed: before.owed - 20_000 });
    expect(await status(card.turnId)).toBe("confirmed");
  });

  it("accepts the exact balance, and the order then leaves her unpaid list", async () => {
    const meena = await find(ALICE, "Meena");
    const card = await propose(ALICE, meena, 50_000);
    expect(await confirm(ALICE, card.turnId)).toMatchObject({ result: "confirmed", payment: { balancePaise: 0 } });
    expect((await find(ALICE, "Meena")).order).toBe("");
  });

  it("a confirmed turn cannot be used again", async () => {
    const card = await propose(ALICE, await find(ALICE, "Meena"), 20_000);
    const first = await confirm(ALICE, card.turnId);
    const after = await money();
    const second = await confirm(ALICE, card.turnId);
    expect(second.result).toBe("already_confirmed");
    expect(second.payment).toEqual(first.payment);
    expect(await money()).toEqual(after);
  });

  it("the table itself refuses a second payment for one turn", async () => {
    const card = await propose(ALICE, await find(ALICE, "Meena"), 20_000);
    await confirm(ALICE, card.turnId);
    await expect(
      pool.query("insert into public.payments (user_id, customer_id, turn_id, amount_paise) select user_id, customer_id, turn_id, 1 from public.payments where turn_id = $1", [card.turnId]),
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("refuses more than the balance, when proposing", async () => {
    const before = await money();
    expect(await propose(ALICE, await find(ALICE, "Meena"), 50_001)).toEqual({ result: "over_balance", balancePaise: 50_000 });
    for (const bad of [0, -100]) expect((await propose(ALICE, await find(ALICE, "Meena"), bad)).result).toBe("bad_amount");
    expect(await money()).toEqual(before);
  });

  it("refuses more than the balance as it is when she confirms", async () => {
    const meena = await find(ALICE, "Meena");
    const early = await propose(ALICE, meena, 40_000);
    const late = await propose(ALICE, meena, 40_000);
    await confirm(ALICE, early.turnId);
    const after = await money();
    expect(await confirm(ALICE, late.turnId)).toEqual({ result: "over_balance", balancePaise: 10_000 });
    expect(await money()).toEqual(after);
    expect(await status(late.turnId)).toBe("needs_clarification");
    expect((await confirm(ALICE, late.turnId)).result).toBe("not_pending");
  });

  it("a failure halfway leaves no payment, no allocation and the turn still pending", async () => {
    const card = await propose(ALICE, await find(ALICE, "Meena"), 20_000);
    const before = await money();
    await pool.query(`create function public.test_break() returns trigger language plpgsql as $$ begin raise exception 'broken on purpose'; end $$;
      create trigger test_break before insert on public.payment_allocations for each row execute function public.test_break()`);
    try {
      await expect(confirm(ALICE, card.turnId)).rejects.toThrow("broken on purpose");
    } finally {
      await pool.query("drop trigger test_break on public.payment_allocations; drop function public.test_break()");
    }
    expect(await money()).toEqual(before);
    expect(await status(card.turnId)).toBe("pending_confirmation");
    expect((await confirm(ALICE, card.turnId)).result).toBe("confirmed");
  });
});

describe("at the same moment", () => {
  it("many confirmations of one turn save one payment", async () => {
    const meena = await find(ALICE, "Meena");
    const card = await propose(ALICE, meena, 20_000);
    const before = await money();
    const results = await together(meena.order, Array.from({ length: 10 }, () => () => confirm(ALICE, card.turnId)));
    expect(results.filter((r) => r.result === "confirmed")).toHaveLength(1);
    expect(results.filter((r) => r.result === "already_confirmed")).toHaveLength(9);
    expect(new Set(results.map((r) => r.payment.paymentId)).size).toBe(1);
    expect(await money()).toEqual({ payments: before.payments + 1, allocations: before.allocations + 1, owed: before.owed - 20_000 });
  });

  it("two different payments cannot both use the same balance", async () => {
    const meena = await find(ALICE, "Meena");
    const cards = [await propose(ALICE, meena, 30_000), await propose(ALICE, meena, 30_000)];
    const before = await money();
    const results = await together(meena.order, cards.map((card) => () => confirm(ALICE, card.turnId)));
    expect(results.map((r) => r.result).toSorted()).toEqual(["confirmed", "over_balance"]);
    expect(await money()).toEqual({ payments: before.payments + 1, allocations: before.allocations + 1, owed: before.owed - 30_000 });
  });

  it("two different payments that both fit are both saved", async () => {
    const meena = await find(ALICE, "Meena");
    const cards = [await propose(ALICE, meena, 20_000), await propose(ALICE, meena, 30_000)];
    const results = await together(meena.order, cards.map((card) => () => confirm(ALICE, card.turnId)));
    expect(results.map((r) => r.result)).toEqual(["confirmed", "confirmed"]);
    expect((await find(ALICE, "Meena")).order).toBe("");
  });

  it("confirm and cancel cannot both win", async () => {
    for (let round = 0; round < 10; round++) {
      const card = await propose(ALICE, await find(ALICE, "Fatima"), 100);
      const before = await money();
      const [confirmed, cancelled] = await Promise.all([confirm(ALICE, card.turnId), call(ALICE, "cancel_turn", { p_turn_id: card.turnId })]);
      const saved = (await money()).payments - before.payments;
      if (saved) expect([confirmed.result, cancelled.result]).toEqual(["confirmed", "already_confirmed"]);
      else expect([confirmed.result, cancelled.result]).toEqual(["not_pending", "cancelled"]);
    }
  });

  it("a reset during a confirmation ends with clean demo data", async () => {
    const meena = await find(ALICE, "Meena");
    const card = await propose(ALICE, meena, 20_000);
    const clean = await money();
    const holder = await pool.connect();
    await holder.query("begin");
    await holder.query("select 1 from public.orders where id = $1 for update", [meena.order]);
    const both = Promise.all([confirm(ALICE, card.turnId), call(ALICE, "seed_test_data")]);
    await new Promise((resolve) => setTimeout(resolve, 200));
    await holder.query("commit");
    holder.release();
    await both;
    expect(await money()).toEqual(clean);
  });
});

describe("correct and cancel", () => {
  it("correcting the amount makes the first card useless", async () => {
    const meena = await find(ALICE, "Meena");
    const wrong = await propose(ALICE, meena, 50_000);
    expect((await call(ALICE, "cancel_turn", { p_turn_id: wrong.turnId })).result).toBe("cancelled");
    const right = await propose(ALICE, meena, 5_000);
    const before = await money();
    expect((await confirm(ALICE, wrong.turnId)).result).toBe("not_pending");
    expect(await money()).toEqual(before);
    expect((await confirm(ALICE, right.turnId)).payment.balancePaise).toBe(45_000);
  });

  it("cancel does not undo a payment that was already saved", async () => {
    const card = await propose(ALICE, await find(ALICE, "Meena"), 20_000);
    await confirm(ALICE, card.turnId);
    const after = await money();
    expect((await call(ALICE, "cancel_turn", { p_turn_id: card.turnId })).result).toBe("already_confirmed");
    expect(await money()).toEqual(after);
  });

  it("a turn that failed or needs an answer cannot be confirmed", async () => {
    for (const state of ["failed", "needs_clarification"]) {
      const before = await money();
      const turn = await call(ALICE, "record_turn", { p_input_kind: "voice", p_language: "kn", p_input_text: "x", p_status: state, p_reason: "test" });
      expect((await confirm(ALICE, turn)).result).toBe("not_pending");
      expect(await money()).toEqual(before);
    }
    await expect(
      call(ALICE, "record_turn", { p_input_kind: "voice", p_language: "kn", p_input_text: "x", p_status: "confirmed", p_reason: null }),
    ).rejects.toThrow("status not allowed");
  });
});

describe("another user's records", () => {
  it("cannot be confirmed or cancelled", async () => {
    const card = await propose(BINDU, await find(BINDU, "Meena"), 20_000);
    const before = [await money(ALICE), await money(BINDU)];
    expect(await confirm(ALICE, card.turnId)).toEqual({ result: "not_found" });
    expect(await call(ALICE, "cancel_turn", { p_turn_id: card.turnId })).toEqual({ result: "not_found" });
    expect(await status(card.turnId)).toBe("pending_confirmation");
    expect([await money(ALICE), await money(BINDU)]).toEqual(before);
  });

  it("cannot receive her payment", async () => {
    const mine = await find(ALICE, "Meena");
    const theirs = await find(BINDU, "Meena");
    for (const target of [theirs, { customer: mine.customer, order: theirs.order }, { customer: theirs.customer, order: mine.order }]) {
      expect(await propose(ALICE, target, 100)).toEqual({ result: "not_found" });
    }
    // Even with full database rights, the keys do not fit together.
    const card = await propose(ALICE, mine, 100);
    await expect(pool.query("update public.turns set order_id = $1 where id = $2", [theirs.order, card.turnId])).rejects.toMatchObject({ code: "23503" });
    await confirm(ALICE, card.turnId);
    await expect(
      pool.query(
        "insert into public.payment_allocations (user_id, customer_id, payment_id, order_id, turn_id, amount_paise) select user_id, customer_id, id, $1, turn_id, 1 from public.payments where turn_id = $2",
        [theirs.order, card.turnId],
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("cannot be read, and nobody can write to a table directly", async () => {
    for (const table of ["customers", "aliases", "orders", "turns", "payments", "payment_allocations", "order_balances"]) {
      const { rows } = await asUser(pool, ALICE, (c) => c.query(`select distinct user_id from public.${table}`));
      expect(rows).toEqual([{ user_id: ALICE }]);
      await expect(asUser(pool, null, (c) => c.query(`select 1 from public.${table}`))).rejects.toMatchObject({ code: "42501" });
      // 55000: PostgreSQL never lets anyone delete through a view that adds things up.
      const refusal = table === "order_balances" ? "55000" : "42501";
      await expect(asUser(pool, ALICE, (c) => c.query(`delete from public.${table}`))).rejects.toMatchObject({ code: refusal });
    }
    await expect(asUser(pool, ALICE, (c) => c.query("update public.orders set total_paise = 1"))).rejects.toMatchObject({ code: "42501" });
    await expect(
      asUser(pool, ALICE, (c) => c.query("insert into public.customers (user_id, name) values ($1, 'x')", [ALICE])),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("are untouched by a reset", async () => {
    const card = await propose(BINDU, await find(BINDU, "Meena"), 20_000);
    await confirm(BINDU, card.turnId);
    const before = await money(BINDU);
    await call(ALICE, "seed_test_data");
    expect(await money(BINDU)).toEqual(before);
  });
});

describe("functions and Today", () => {
  it("every function is closed to signed-out callers, and privileged ones pin their search path", async () => {
    const { rows } = await pool.query(`
      select proname, prosecdef, coalesce(proconfig, '{}') as config,
        has_function_privilege('anon', oid, 'execute') as anon,
        has_function_privilege('authenticated', oid, 'execute') as authenticated,
        coalesce(proacl::text, '=X') ~ '[{,]=X' as everyone
      from pg_proc where pronamespace = 'public'::regnamespace and proname <> 'seed_test_data' order by proname collate "C"`);
    expect(rows.map((r) => r.proname)).toEqual(["add_document", "answer_review", "ask_question", "attest_entry", "audit_trail", "batch_context", "business_analytics", "business_report", "cancel_conversation", "cancel_turn", "catalogue", "confirm_batch", "confirm_turn", "correct_turn", "create_share", "customer_detail", "customer_list", "decide_row", "document_file", "entry_detail", "entry_history", "find_reviewer", "import_statement", "issue_receipt", "known_rows", "match_context", "my_passports", "my_profile", "my_role", "my_shares", "open_conversation", "orders_on", "passport", "passport_check", "payment_book", "price_on", "propose_payment", "propose_step", "recent_entries", "record_expense", "record_turn", "remove_import", "reset_and_seed_demo", "reset_demo", "reverse_turn", "review_document", "review_entry", "review_queue", "review_share", "revoke_passport", "revoke_share", "save_batch", "save_business", "save_catalogue_item", "save_profile", "saved_entry", "saved_payment", "statement_book", "statement_row", "store_passport", "submit_review", "today_summary", "turn_card", "update_customer"]);
    for (const row of rows) {
      // A visitor can only ask whether a passport is valid. Attesting without being shown the entry is closed to everyone.
      expect(row, row.proname).toMatchObject({ anon: row.proname === "passport_check", authenticated: row.proname !== "attest_entry", everyone: false });
      expect(row.config).toEqual(['search_path=""']);
    }
    expect(rows.filter((r) => r.prosecdef).map((r) => r.proname)).toEqual(["add_document", "answer_review", "ask_question", "attest_entry", "cancel_conversation", "cancel_turn", "confirm_batch", "confirm_turn", "correct_turn", "create_share", "decide_row", "find_reviewer", "import_statement", "issue_receipt", "my_profile", "my_role", "open_conversation", "passport_check", "propose_payment", "propose_step", "record_expense", "record_turn", "remove_import", "reset_and_seed_demo", "reset_demo", "reverse_turn", "review_document", "review_entry", "review_queue", "review_share", "revoke_passport", "revoke_share", "save_batch", "save_business", "save_catalogue_item", "save_profile", "store_passport", "submit_review", "update_customer"]);
  });

  it("every table has row level security on", async () => {
    const { rows } = await pool.query("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity");
    expect(rows).toEqual([]);
  });

  it("Today shows what is owed, and counts only money received today that was not voided", async () => {
    const start = await call(ALICE, "today_summary");
    expect(start).toMatchObject({ owedPaise: 810_000, receivedPaise: 0 });
    expect(start.orders).toHaveLength(5);
    const card = await propose(ALICE, await find(ALICE, "Meena"), 20_000);
    await confirm(ALICE, card.turnId);
    expect(await call(ALICE, "today_summary")).toMatchObject({ owedPaise: 790_000, receivedPaise: 20_000 });

    // The day is the one in India, not the one in UTC, and it is the business day of the entry.
    const { rows } = await pool.query("select received_on = (now() at time zone 'Asia/Kolkata')::date as today from public.payments where turn_id = $1", [card.turnId]);
    expect(rows[0].today).toBe(true);
    await pool.query("update public.payments set received_on = received_on - 1 where turn_id = $1", [card.turnId]);
    expect(await call(ALICE, "today_summary")).toMatchObject({ receivedPaise: 0 });

    await pool.query("update public.payments set received_on = received_on + 1, voided_at = now() where turn_id = $1", [card.turnId]);
    expect(await call(ALICE, "today_summary")).toMatchObject({ owedPaise: 810_000, receivedPaise: 0 });
  });

  it("the demo data has two Lakshmis, both with an unpaid order", async () => {
    const book: Customer[] = await call(ALICE, "payment_book");
    const lakshmis = book.filter((c) => c.name === "Lakshmi");
    expect(lakshmis.map((c) => [c.note, c.orders.length])).toEqual([["Gandhi Nagar", 1], ["Jayanagar", 1]]);
  });
});
