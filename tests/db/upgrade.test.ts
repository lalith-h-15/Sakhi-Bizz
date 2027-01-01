// The project that is online already has the first four migrations and real records.
// This applies the newer ones on top of such records and checks that every figure stays the same.
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";
import { expect, inject, it } from "vitest";
import { indiaToday } from "@/lib/dates";
import { ALICE, asUser, CHITRA, rpc } from "./postgres.mjs";

const read = (path: string) => readFile(new URL(`../../supabase/${path}`, import.meta.url), "utf8");

it("adds the business book to a database in use without changing a record or a figure, and verify.sql passes", async () => {
  const url = inject("databaseUrl");
  const server = new pg.Client(url);
  await server.connect();
  await server.query("drop database if exists upgraded");
  await server.query("create database upgraded");
  const pool = new pg.Pool({ connectionString: url.replace(/\/postgres$/, "/upgraded") });
  try {
    // The roles belong to the whole server and are already there.
    await pool.query((await readFile(new URL("./supabase-stub.sql", import.meta.url), "utf8")).replaceAll(/^create role .*$/gm, ""));
    const files = (await readdir(new URL("../../supabase/migrations/", import.meta.url))).toSorted();
    expect(files.length).toBeGreaterThanOrEqual(8);
    expect(files[6]).toBe("20261231090000_aud09_aud10_hardening.sql");
    expect(files[7]).toBe("20261231100000_judge_demo_atomic_seed.sql");
    for (const file of files.slice(0, 4)) await pool.query(await read(`migrations/${file}`));
    await pool.query("insert into auth.users (id) values ($1), ($2)", [ALICE, CHITRA]);
    await pool.query("insert into private.demo_users (user_id) values ($1)", [ALICE]);
    const call = (user: string, name: string, args?: Record<string, unknown>) => asUser(pool, user, (client) => rpc(client, name, args));

    // Alice still has the invented records of the old reset. Chitra has records of her own.
    await call(ALICE, "reset_demo");
    const [customer] = (await pool.query("insert into public.customers (user_id, name) values ($1, 'Rekha') returning id", [CHITRA])).rows;
    const [order] = (await pool.query("insert into public.orders (user_id, customer_id, item, total_paise, created_at) values ($1, $2, 'Blouse', 90000, '2026-01-31 20:00+00') returning id", [CHITRA, customer.id])).rows;
    const pay = async (paise: number) => {
      const card = await call(CHITRA, "propose_payment", { p_input_kind: "typed", p_language: "en", p_input_text: "x", p_customer_id: customer.id, p_order_id: order.id, p_amount_paise: paise });
      expect((await call(CHITRA, "confirm_turn", { p_turn_id: card.turnId })).result).toBe("confirmed");
      return card.turnId as string;
    };
    await pay(20_000);
    const wrong = await pay(10_000);
    await call(CHITRA, "reverse_turn", { p_turn_id: wrong, p_reason: "mistake", p_balance_paise: 60_000, p_advance_paise: 0 });
    await pool.query("update public.payments set received_at = '2026-03-31 19:00+00' where user_id = $1 and voided_at is null", [CHITRA]);

    const rows = async () => {
      const counts: Record<string, number> = {};
      for (const table of ["customers", "aliases", "orders", "turns", "payments", "payment_allocations", "ledger_events"]) counts[table] = (await pool.query(`select count(*) as n from public.${table}`)).rows[0].n;
      return counts;
    };
    const owed = async () => (await pool.query("select order_id, balance_paise from public.order_balances order by order_id")).rows;
    const before = { rows: await rows(), owed: await owed(), advances: (await pool.query("select * from public.unused_advances order by 1, 2")).rows.length };

    await pool.query(await read(`migrations/${files[4]}`));

    expect({ rows: await rows(), owed: await owed(), advances: (await pool.query("select * from public.unused_advances order by 1, 2")).rows.length }).toEqual(before);
    // The dates are those of India: both moments were already the next day there.
    expect((await pool.query("select ordered_on::text as day from public.orders where id = $1", [order.id])).rows).toEqual([{ day: "2026-02-01" }]);
    const april = await call(CHITRA, "business_report", { p_from: "2026-04-01", p_to: "2026-04-01" });
    expect(april).toMatchObject({ receivedPaise: 20_000 });
    // The old code goes on working until the new code is online.
    expect(await call(CHITRA, "today_summary")).toMatchObject({ owedPaise: 70_000 });
    await pay(5_000);
    expect(await call(CHITRA, "business_report", { p_from: indiaToday(), p_to: indiaToday() })).toMatchObject({ receivedPaise: 5_000, duePaise: 65_000 });

    // The sixth one, on top of records the fifth one made.
    const all = async () => ({ rows: await rows(), owed: await owed(), report: await call(CHITRA, "business_report", { p_from: "2026-01-01", p_to: indiaToday() }), history: await call(CHITRA, "entry_history"), today: await call(CHITRA, "today_summary") });
    const then = await all();
    await pool.query(await read(`migrations/${files[5]}`));
    expect(await all()).toEqual(then);
    await pool.query(await read(`migrations/${files[6]}`));
    expect(await all()).toEqual(then);
    // The code that is online now goes on working until the new code is there.
    await pay(1_000);
    await call(CHITRA, "save_profile", { p_owner_name: "Chitra", p_business_name: "", p_language: "kn" });
    expect(await call(CHITRA, "my_profile")).toMatchObject({ ownerName: "Chitra", language: "kn", entryPreference: "voice", practice: false, hasEntries: true });
    expect(await call(CHITRA, "business_analytics", { p_from: "2026-02-01", p_to: "2026-02-28" })).toMatchObject({ salesPaise: 90_000, orderCount: 1, averagePaise: 90_000 });

    // Emptying the demo account takes its invented records away and nothing of anyone else.
    await call(ALICE, "reset_demo");
    expect((await pool.query("select user_id, count(*) as n from public.customers group by 1")).rows).toEqual([{ user_id: CHITRA, n: 1 }]);
    await expect(call(CHITRA, "reset_demo")).rejects.toThrow("not a demo user");

    const checks = (await pool.query(await read("verify.sql"))).rows as { n: number; what: string; result: string }[];
    expect(checks).toHaveLength(23);
    expect(checks.filter(({ result }) => result !== "PASS")).toEqual([]);

    // Running files 5 and 6 twice stops at once and changes nothing.
    for (const file of files.slice(4, 6)) {
      const again = await pool.connect();
      await expect(again.query(await read(`migrations/${file}`))).rejects.toThrow(/already exists/);
      await again.query("rollback");
      again.release();
    }
  } finally {
    await pool.end();
    await server.query("drop database if exists upgraded with (force)");
    await server.end();
  }
});
