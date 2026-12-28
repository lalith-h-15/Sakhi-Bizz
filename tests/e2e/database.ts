import pg from "pg";
import { DATABASE_PORT } from "./ports.mjs";

pg.types.setTypeParser(pg.types.builtins.INT8, Number);

/** Reads and prepares the test database directly, past the app. Only ever a throwaway database on this computer. */
export async function sql<T = Record<string, unknown>>(text: string, values: unknown[] = []): Promise<T[]> {
  const url = process.env.E2E_DATABASE_URL ?? `postgresql://postgres:postgres@localhost:${DATABASE_PORT}/postgres`;
  if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("E2E_DATABASE_URL must be on this computer.");
  const client = new pg.Client(url);
  await client.connect();
  try {
    return (await client.query(text, values)).rows as T[];
  } finally {
    await client.end();
  }
}

/** The user the browser signs in as. */
export async function demoUser(): Promise<string> {
  const [row] = await sql<{ id: string }>("select user_id as id from public.customers where name = 'Fatima' and user_id in (select user_id from private.demo_users) and user_id <> '22222222-2222-4222-8222-222222222222' order by created_at desc limit 1");
  return row!.id;
}

/** A customer with one unpaid order, invented for one test. The demo reset removes both. */
export async function addCustomer(user: string, name: string, note: string | null, item: string, paise: number) {
  const [customer] = await sql<{ id: string }>("insert into public.customers (user_id, name, note) values ($1, $2, $3) returning id", [user, name, note]);
  const [order] = await sql<{ id: string }>("insert into public.orders (user_id, customer_id, item, total_paise) values ($1, $2, $3, $4) returning id", [user, customer!.id, item, paise]);
  return { customer: customer!.id, order: order!.id };
}

/** Every financial row of one user, and what they still owe on one order. */
export async function ledger(user: string, order: string) {
  const [row] = await sql<{ payments: number; allocations: number; reversed: number; balance: number }>(
    `select (select count(*) from public.payments where user_id = $1 and voided_at is null) as payments,
            (select count(*) from public.payment_allocations where user_id = $1 and voided_at is null) as allocations,
            (select count(*) from public.ledger_events where user_id = $1 and event = 'reversed') as reversed,
            (select balance_paise from public.order_balances where user_id = $1 and order_id = $2) as balance`,
    [user, order],
  );
  return row!;
}
