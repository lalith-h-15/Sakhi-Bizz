// Tests upgrading from the ACTUAL OLD (pre-60ca595) migration 5 state:
//   OLD migration 5 -> patch_old_business_book -> migration 6 -> migration 7 -> verify.sql (23/23 PASS)
import { execFileSync } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { expect, inject, it } from "vitest";
import { addDays, indiaToday } from "@/lib/dates";
import { kit } from "./kit";
import { ALICE, asUser, CHITRA, rpc } from "./postgres.mjs";

const read = (path: string) => readFile(new URL(`../../supabase/${path}`, import.meta.url), "utf8");
const repoDir = fileURLToPath(new URL("../..", import.meta.url));
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString("base64");

it("upgrades OLD migration 5 -> corrective patch -> migration 6 -> migration 7, preserves all data, and passes verify.sql 23/23", async () => {
  const url = inject("databaseUrl");
  const server = new pg.Client(url);
  await server.connect();
  await server.query("drop database if exists old_m5_upgrade");
  await server.query("create database old_m5_upgrade");
  const pool = new pg.Pool({ connectionString: url.replace(/\/postgres$/, "/old_m5_upgrade") });
  try {
    await pool.query((await readFile(new URL("./supabase-stub.sql", import.meta.url), "utf8")).replaceAll(/^create role .*$/gm, ""));
    const files = (await readdir(new URL("../../supabase/migrations/", import.meta.url))).toSorted();
    expect(files.length).toBeGreaterThanOrEqual(7);
    expect(files[5]).toBe("20261230090000_catalogue_statements_reviews.sql");
    expect(files[6]).toBe("20261231090000_aud09_aud10_hardening.sql");

    // Apply migrations 1-4 and the EXACT OLD (pre-60ca595) migration 5 from commit c2c31a1.
    for (const file of files.slice(0, 4)) await pool.query(await read(`migrations/${file}`));
    const oldM5Sql = execFileSync("git", ["show", "c2c31a1:supabase/migrations/20261229090000_business_book.sql"], { cwd: repoDir, encoding: "utf8", maxBuffer: 5 * 1024 * 1024 });
    await pool.query("insert into auth.users (id) values ($1), ($2)", [ALICE, CHITRA]);
    await pool.query("insert into private.demo_users (user_id) values ($1)", [ALICE]);

    // Seed the exact production-like baseline BEFORE OLD migration 5 (matches iixqtklfzvirwhasruws):
    // 4 customers, 25 aliases, 5 orders (890000), 2 confirmed + 8 failed turns (10), 2 payments (80000), 2 allocations, 0 ledger_events.
    const call = (user: string, name: string, args?: Record<string, unknown>) => asUser(pool, user, (client) => rpc(client, name, args));
    await call(ALICE, "reset_demo");
    const cust = (await pool.query("select id from public.customers where user_id = $1 limit 1", [ALICE])).rows[0].id as string;
    for (let i = 0; i < 8; i++) {
      await pool.query(
        "insert into public.turns (user_id, input_kind, language, input_text, status, kind, customer_id) values ($1, 'typed', 'en', 'failed test', 'failed', 'payment', $2)",
        [ALICE, cust],
      );
    }

    // Apply OLD migration 5 (as production iixqtklfzvirwhasruws currently has it).
    await pool.query(oldM5Sql);

    const snapshot = async () => {
      const counts: Record<string, string> = {};
      for (const table of ["customers", "aliases", "orders", "turns", "payments", "payment_allocations", "ledger_events", "order_balances"]) {
        counts[table] = String((await pool.query(`select count(*)::bigint as n from public.${table}`)).rows[0].n);
      }
      const sums = (await pool.query(`
        select
          (select coalesce(sum(amount_paise), 0)::bigint from public.payments)::text as received,
          (select coalesce(sum(total_paise), 0)::bigint from public.orders)::text as orders,
          (select coalesce(sum(balance_paise), 0)::bigint from public.order_balances)::text as owed,
          (select (count(*) - count(distinct turn_id))::bigint from public.payments)::text as dup_turns
      `)).rows[0];
      return { counts, sums };
    };

    const before = await snapshot();
    expect(before.counts).toEqual({
      customers: "4", aliases: "25", orders: "5", turns: "10", payments: "2", payment_allocations: "2", ledger_events: "0", order_balances: "5",
    });
    expect(before.sums).toEqual({ received: "80000", orders: "890000", owed: "810000", dup_turns: "0" });

    // Confirm all 5 repaired objects are missing BEFORE the patch (exact production forensic match).
    expect((await pool.query("select count(*)::int as n from information_schema.columns where table_schema='public' and (table_name, column_name) in (('turns','before_status'),('payment_allocations','released_by'),('payment_allocations','released_paise'))")).rows[0].n).toBe(0);
    expect((await pool.query("select count(*)::int as n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where (n.nspname, p.proname) in (('public','orders_on'),('private','put_money_back'))")).rows[0].n).toBe(0);

    // Execute: corrective patch -> migration 6 -> migration 7.
    const patchSql = await read("patches/20261229120000_patch_old_business_book.sql");
    await pool.query(patchSql);
    expect(await snapshot()).toEqual(before);

    // Running the patch a second time must refuse cleanly and change nothing.
    const again = await pool.connect();
    await expect(again.query(patchSql)).rejects.toThrow(/already exists/);
    await again.query("rollback");
    again.release();

    await pool.query(await read(`migrations/${files[5]}`));
    expect(await snapshot()).toEqual(before);

    await pool.query(await read(`migrations/${files[6]}`));
    expect(await snapshot()).toEqual(before);

    // Verify ALL 23 checks PASS.
    const checks = (await pool.query(await read("verify.sql"))).rows as { n: number; what: string; result: string }[];
    expect(checks).toHaveLength(23);
    expect(checks.filter(({ result }) => result !== "PASS")).toEqual([]);

    // Verify AUD-07 (before_status + put_money_back), AUD-08 (orders_on), AUD-09 (answered keeps personal), AUD-10 (empty file rejected).
    await pool.query("insert into private.reviewers (user_id, name, group_name, code) values ($1, 'Kavya', 'Namma SHG', 'SHG12345')", [CHITRA]);
    const k = kit(pool);
    const today = indiaToday();
    const yesterday = addDays(today, -1);

    const o = await k.post(ALICE, [{ kind: "order", newCustomer: "Meena2", newKey: "m2", item: "Saree", amountPaise: 100_000, on: yesterday }]);
    const orderId = o.entries[0].orderId as string;
    await k.post(ALICE, [{ kind: "payment", customerId: o.entries[0].customerId, orderId, amountPaise: 60_000, method: "cash", on: yesterday }]);
    const done = await k.post(ALICE, [{ kind: "order_done", customerId: o.entries[0].customerId, orderId, on: today }]);
    const cancel = await k.post(ALICE, [{ kind: "order_cancel", customerId: o.entries[0].customerId, orderId, on: today }]);

    // AUD-08: yesterday's report still sees the order and its 60,000 paid / 40,000 due.
    const yestReport = await k.call(ALICE, "business_report", { p_from: yesterday, p_to: yesterday });
    expect(yestReport.duePaise).toBe(810_000 + 40_000);

    // AUD-07: undoing cancel restores 'done' status AND puts the 60,000 back on the order.
    expect((await k.undo(ALICE, cancel.entries[0].turnId as string)).result).toBe("reversed");
    expect((await pool.query("select status from public.orders where id = $1", [orderId])).rows[0].status).toBe("done");
    expect((await pool.query("select balance_paise::int as b from public.order_balances where order_id = $1", [orderId])).rows[0].b).toBe(40_000);
    expect(done.entries[0].turnId).toBeTruthy();

    // AUD-09: owner's answered reply does not clear reviewer's personal flag.
    const inc = await k.post(ALICE, [{ kind: "income", on: today, amountPaise: 25_000, category: "other", item: "scrap" }]);
    const incTurn = inc.entries[0].turnId as string;
    const share = await k.call(ALICE, "create_share", { p_code: "SHG12345", p_purpose: "check", p_turn_ids: [incTurn], p_documents: false, p_names: false, p_days: 7 });
    await k.call(CHITRA, "review_entry", { p_share_id: share.id, p_turn_id: incTurn });
    await k.call(CHITRA, "submit_review", { p_share_id: share.id, p_turn_id: incTurn, p_outcome: "personal", p_note: "looks personal" });
    await k.call(ALICE, "answer_review", { p_share_id: share.id, p_turn_id: incTurn, p_note: "shop scrap cloth" });
    expect((await k.call(ALICE, "passport", { p_from: today, p_to: today })).reviews.personal).toBe(1);

    // AUD-10: empty/bad document rejected, valid JPEG accepted.
    expect((await k.call(ALICE, "add_document", { p_turn_id: incTurn, p_file_type: "image/jpeg", p_file_base64: "" })).result).toBe("bad_file");
    expect((await k.call(ALICE, "add_document", { p_turn_id: incTurn, p_file_type: "image/jpeg", p_file_base64: JPEG })).result).toBe("added");
  } finally {
    await pool.end();
    await server.query("drop database if exists old_m5_upgrade with (force)");
    await server.end();
  }
});
