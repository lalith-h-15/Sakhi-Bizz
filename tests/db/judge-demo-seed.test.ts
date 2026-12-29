// Atomic Judge Demo reset-and-seed RPC:
// - Strictly restricted to users in private.demo_users (42501 for everyone else)
// - Runs reset + all seed steps inside a single PostgreSQL transaction
// - Deterministically produces reconciled financial totals on every run
import pg from "pg";
import { afterAll, beforeAll, expect, inject, it } from "vitest";
import { ALICE, asUser, CHITRA, rpc } from "./postgres.mjs";

let pool: pg.Pool;
beforeAll(() => void (pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: 5 })));
afterAll(async () => {
  await pool.query("delete from public.orders where user_id = $1", [CHITRA]);
  await pool.query("delete from public.customers where user_id = $1", [CHITRA]);
  await pool.end();
});

const count = async (user: string) => {
  const { rows } = await pool.query(
    `select (select count(*)::int from public.customers where user_id = $1) as customers,
            (select count(*)::int from public.orders where user_id = $1) as orders,
            (select count(*)::int from public.statement_rows where user_id = $1) as statement_rows`,
    [user],
  );
  return rows[0];
};

it("blocks unauthenticated and non-demo real users with 42501 and leaves real records intact", async () => {
  await expect(asUser(pool, null, (client) => rpc(client, "reset_and_seed_demo"))).rejects.toMatchObject({ code: "42501" });

  const { rows } = await pool.query("insert into public.customers (user_id, name) values ($1, 'Real customer') returning id", [CHITRA]);
  await pool.query("insert into public.orders (user_id, customer_id, item, total_paise) values ($1, $2, 'Blouse', 50000)", [CHITRA, rows[0].id]);

  await expect(asUser(pool, CHITRA, (client) => rpc(client, "reset_and_seed_demo"))).rejects.toMatchObject({ code: "42501" });
  expect(await count(CHITRA)).toEqual({ customers: 1, orders: 1, statement_rows: 0 });
});

it("atomically seeds the deterministic judge demo dataset and reconciles totals", async () => {
  const out = await asUser(pool, ALICE, (client) => client.query("select public.reset_and_seed_demo('2026-12-29'::date) as out"));
  expect(out.rows[0].out).toEqual({ ok: true, seeded: 11, statementRows: 6 });

  const summary = await asUser(pool, ALICE, (client) => rpc(client, "today_summary"));
  expect(summary.owedPaise).toBe(100_000); // Meena 500 + Fatima 500

  const report = await asUser(pool, ALICE, (client) =>
    client.query("select public.business_report('2026-12-01'::date, '2026-12-31'::date) as out"),
  );
  expect(report.rows[0].out.orderValuePaise).toBe(229_000);
  expect(report.rows[0].out.receivedPaise).toBe(229_000);
  expect(report.rows[0].out.expensePaise).toBe(140_000);
  expect(report.rows[0].out.duePaise).toBe(100_000);

  const states = await pool.query(
    "select state, count(*)::int as n from public.statement_rows where user_id = $1 group by state order by state",
    [ALICE],
  );
  expect(Object.fromEntries(states.rows.map((r) => [r.state, r.n]))).toEqual({
    business: 2,
    open: 2,
    personal: 1,
    unknown: 1,
  });

  // Repeated execution is deterministic and idempotent.
  const out2 = await asUser(pool, ALICE, (client) => client.query("select public.reset_and_seed_demo('2026-12-29'::date) as out"));
  expect(out2.rows[0].out).toEqual({ ok: true, seeded: 11, statementRows: 6 });
  expect(await count(ALICE)).toEqual({ customers: 5, orders: 4, statement_rows: 6 });

  // Real entrepreneur records remain untouched.
  expect(await count(CHITRA)).toEqual({ customers: 1, orders: 1, statement_rows: 0 });
});
