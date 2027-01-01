// The money example of the brief, what a visitor of the public sample may run, and the optional business details.
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, expect, inject, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { indiaToday } from "@/lib/dates";
import { VISITOR_READS } from "@/lib/public-demo";
import { kit, uid } from "./kit";
import { BINDU, CHITRA } from "./postgres.mjs";

let pool: pg.Pool;
beforeAll(() => void (pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: 5 })));
const clean = async () => {
  await pool.query("select set_config('request.jwt.claims', $1, false), public.reset_demo()", [JSON.stringify({ sub: BINDU, role: "authenticated" })]);
};
afterAll(async () => {
  await clean();
  await pool.end();
});

it("1,200 ordered, 300 advance, 500 paid leaves 400; taking the 500 back leaves 900 and keeps the entry", async () => {
  await clean();
  const { call, post, undo } = kit(pool);
  const order = uid();
  const made = await post(BINDU, [
    { id: order, on: indiaToday(), kind: "order", newCustomer: "Asha", newKey: "a", item: "Blouse", amountPaise: 120_000 },
    { on: indiaToday(), kind: "payment", newCustomer: "Asha", newKey: "a", forItem: order, amountPaise: 30_000, method: "cash" },
  ]);
  expect(made).toMatchObject({ result: "saved" });
  const { customerId, orderId } = made.entries[0];
  expect((await call(BINDU, "today_summary")).owedPaise).toBe(90_000);
  const paid = await post(BINDU, [{ on: indiaToday(), kind: "payment", customerId, orderId, amountPaise: 50_000, method: "cash" }]);
  expect((await call(BINDU, "today_summary")).owedPaise).toBe(40_000);
  // More than is owed is not saved without her saying that the rest is an advance.
  expect((await post(BINDU, [{ on: indiaToday(), kind: "payment", customerId, orderId, amountPaise: 40_001, method: "cash" }])).result).not.toBe("saved");

  await undo(BINDU, paid.entries[0].turnId);
  const after = await call(BINDU, "today_summary");
  expect(after.owedPaise).toBe(90_000);
  expect(after.advances).toEqual([]);
  const history = await call(BINDU, "entry_history", { p_from: null, p_to: null, p_customer_id: null, p_kinds: null, p_status: "reversed", p_search: null, p_before_on: null, p_before_seq: null, p_limit: 10 });
  expect(history.entries).toMatchObject([{ amountPaise: 50_000, reversed: { reason: "mistake" } }]);
});

it("every function a visitor of the sample may run is declared unable to write", async () => {
  const { rows } = await pool.query("select proname, provolatile from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1)", [[...VISITOR_READS]]);
  expect(rows.map((row) => row.proname).toSorted()).toEqual([...VISITOR_READS].toSorted());
  expect(rows.filter((row) => row.provolatile === "v")).toEqual([]);
});

it("keeps where she is and her number unless she changes them, and never forgets that setup is done", async () => {
  await clean();
  const { call } = kit(pool);
  const base = { ownerName: "Rekha", businessName: "Rekha Foods", language: "en", businessType: "manufacturing", homeBased: true, entryPreference: "voice", practice: false };
  const mine = () => call(BINDU, "my_profile");
  await call(BINDU, "save_business", { p_profile: { ...base, place: "Hubli", contact: "9876543210" } });
  expect(await mine()).toMatchObject({ onboardingCompleted: false, place: "Hubli", contact: "9876543210", businessType: "manufacturing" });
  await call(BINDU, "save_business", { p_profile: { ...base, onboardingCompleted: true } });
  await call(BINDU, "save_business", { p_profile: { ...base, businessName: "Rekha's Kitchen", contact: "" } });
  expect(await mine()).toMatchObject({ onboardingCompleted: true, place: "Hubli", contact: null, businessName: "Rekha's Kitchen", hasEntries: false });
  // Another account sees none of it.
  expect(await call(CHITRA, "my_profile")).toMatchObject({ place: null, contact: null, businessName: null });
});

it("verify.sql still passes and status.sql sees the two newest files", async () => {
  const read = (file: string) => readFile(new URL(`../../supabase/${file}`, import.meta.url), "utf8");
  // The test database holds the function that makes test records, which a real one must not have (check 20).
  const checks = (await pool.query<{ n: number; result: string }>(await read("verify.sql"))).rows;
  expect(checks.filter((row) => row.result !== "PASS" && row.n !== 20)).toEqual([]);
  const status = (await pool.query<{ n: number; value: string }>(await read("status.sql"))).rows.filter((row) => row.n >= 40);
  expect(status.map((row) => row.value)).toEqual(status.map(() => "applied"));
  expect(status).toHaveLength(8);
});

it("the six newest migration files can be run again, in order, as the go-live steps say", async () => {
  for (const file of ["20261231090000_aud09_aud10_hardening", "20261231100000_judge_demo_atomic_seed", "20270101120000_reversal_history_and_passport_undecided",
    "20270101140000_meena_tailoring_demo", "20270101150000_onboarding_completed", "20270102090000_business_details"]) {
    await pool.query(await readFile(new URL(`../../supabase/migrations/${file}.sql`, import.meta.url), "utf8"));
  }
  const [row] = (await pool.query("select pg_get_functiondef('public.my_profile()'::regprocedure) as def")).rows;
  expect(row.def).toContain("business_place");
});
