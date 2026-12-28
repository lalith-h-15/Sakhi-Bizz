// Starts a real, throwaway PostgreSQL server and applies the migration to it.
// It is the PostgreSQL program itself, downloaded by npm, not an imitation.
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";

pg.types.setTypeParser(pg.types.builtins.INT8, Number);

const MIGRATIONS = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));

export const ALICE = "11111111-1111-4111-8111-111111111111";
export const BINDU = "22222222-2222-4222-8222-222222222222";
export const CHITRA = "33333333-3333-4333-8333-333333333333";

/** @param {number} port */
export async function startPostgres(port) {
  const server = new EmbeddedPostgres({
    databaseDir: await mkdtemp(join(tmpdir(), "sakhibiz-pg-")),
    port,
    user: "postgres",
    password: "postgres",
    persistent: false,
    createPostgresUser: process.getuid?.() === 0,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
  });
  await server.initialise();
  await server.start();
  const url = `postgresql://postgres:postgres@localhost:${port}/postgres`;

  const admin = new pg.Client(url);
  await admin.connect();
  await admin.query(await readFile(new URL("./supabase-stub.sql", import.meta.url), "utf8"));
  for (const file of (await readdir(MIGRATIONS)).toSorted()) await admin.query(await readFile(join(MIGRATIONS, file), "utf8"));
  await admin.query(await readFile(new URL("./test-data.sql", import.meta.url), "utf8"));
  await admin.query("insert into auth.users (id) values ($1), ($2), ($3)", [ALICE, BINDU, CHITRA]);
  // Chitra stands for someone with real records, so she is not named as a demo user.
  await admin.query("insert into private.demo_users (user_id) values ($1), ($2)", [ALICE, BINDU]);
  await admin.end();

  return { url, stop: () => server.stop() };
}

/**
 * Runs `work` in one transaction as a signed-in user, the way Supabase's API does.
 * @template T
 * @param {pg.Pool} pool
 * @param {string | null} userId null means not signed in
 * @param {(client: pg.PoolClient) => Promise<T>} work
 * @returns {Promise<T>}
 */
export async function asUser(pool, userId, work) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const role = userId ? "authenticated" : "anon";
    await client.query(`set local role ${role}`);
    await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId ?? undefined, role })]);
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Calls one database function with named arguments and returns its value.
 * @param {pg.PoolClient} client
 * @param {string} name
 * @param {Record<string, unknown>} [args]
 */
export async function rpc(client, name, args = {}) {
  const keys = Object.keys(args);
  for (const word of [name, ...keys]) if (!/^[a-z0-9_]+$/.test(word)) throw new Error(`Bad name: ${word}`);
  const list = keys.map((key, i) => `${key} => $${i + 1}`).join(", ");
  // JSON arguments arrive as text, the way Supabase's API passes them on. A list of texts is a real array.
  const plain = (/** @type {unknown} */ value) => value === null || typeof value !== "object" || (Array.isArray(value) && value.length > 0 && value.every((one) => typeof one === "string"));
  const values = Object.values(args).map((value) => (plain(value) ? value : JSON.stringify(value)));
  const { rows } = await client.query(`select public.${name}(${list}) as value`, values);
  return rows[0].value;
}
