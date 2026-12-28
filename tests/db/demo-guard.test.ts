// The demo reset deletes records, so it must be impossible for anyone who is not a named demo user.
import pg from "pg";
import { afterAll, beforeAll, expect, inject, it } from "vitest";
import { ALICE, asUser, CHITRA, rpc } from "./postgres.mjs";

let pool: pg.Pool;
beforeAll(() => void (pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: 5 })));
afterAll(() => pool.end());

const reset = (user: string | null) => asUser(pool, user, (client) => rpc(client, "reset_demo"));
const count = async (user: string) => {
  const { rows } = await pool.query(
    `select (select count(*) from public.customers where user_id = $1) as customers, (select count(*) from public.orders where user_id = $1) as orders`,
    [user],
  );
  return rows[0];
};

it("refuses a user with real records and leaves them as they were", async () => {
  const { rows } = await pool.query("insert into public.customers (user_id, name) values ($1, 'Real customer') returning id", [CHITRA]);
  await pool.query("insert into public.orders (user_id, customer_id, item, total_paise) values ($1, $2, 'Blouse', 50000)", [CHITRA, rows[0].id]);
  await expect(reset(CHITRA)).rejects.toThrow("not a demo user");
  expect(await count(CHITRA)).toEqual({ customers: 1, orders: 1 });

  // A demo user's own reset does not reach her either.
  await asUser(pool, ALICE, (client) => rpc(client, "seed_test_data"));
  expect(await count(ALICE)).toEqual({ customers: 4, orders: 5 });
  await reset(ALICE);
  expect(await count(CHITRA)).toEqual({ customers: 1, orders: 1 });
  // And it leaves an empty account, without any invented record.
  expect(await count(ALICE)).toEqual({ customers: 0, orders: 0 });
});

it("cannot be opened from the app", async () => {
  await expect(reset(null)).rejects.toMatchObject({ code: "42501" });
  for (const sql of [
    `insert into private.demo_users (user_id) values ('${CHITRA}')`,
    "select * from private.demo_users",
    "select private.reset_demo_data()",
    "select public.reset_demo_data()",
  ]) {
    await expect(asUser(pool, CHITRA, (client) => client.query(sql))).rejects.toThrow(/permission denied|does not exist/);
  }
  await expect(reset(CHITRA)).rejects.toThrow("not a demo user");
});
