// Sharing with a group reviewer, signed passports and the record of who did what, against a real PostgreSQL server.
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest";
import { addDays, indiaToday } from "@/lib/dates";
import { ALICE, asUser, BINDU, CHITRA, rpc } from "./postgres.mjs";

const DEEPA = "44444444-4444-4444-8444-444444444444";
let pool: pg.Pool;
const call = (user: string | null, name: string, args?: Record<string, unknown>) => asUser(pool, user, (client) => rpc(client, name, args));
beforeAll(async () => {
  pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: 10 });
  await pool.query("insert into auth.users (id) values ($1) on conflict do nothing", [DEEPA]);
  await pool.query("insert into private.reviewers (user_id, name, group_name, code) values ($1, 'Chitra', 'Jyothi group', 'CHITRA01'), ($2, 'Deepa', 'Other group', 'DEEPA001')", [CHITRA, DEEPA]);
});
afterAll(async () => {
  await call(ALICE, "reset_demo");
  await pool.query("delete from private.reviewers");
  await pool.end();
});
beforeEach(() => call(ALICE, "reset_demo"));

const TODAY = indiaToday();
const POST = { on: TODAY, amountPaise: null, item: null, customerId: null, newCustomer: null, newKey: null, aliases: [], remember: null, orderId: null, forItem: null, restAsAdvance: false, dueOn: null, method: null, category: null };
async function save(posts: Record<string, unknown>[]): Promise<string[]> {
  const items = posts.map((post) => ({ id: crypto.randomUUID(), said: "her private words", inputKind: "typed", post: { ...POST, ...post } }));
  const batch = await call(ALICE, "save_batch", { p_batch_id: null, p_version: null, p_language: "en", p_items: items });
  const reply = await call(ALICE, "confirm_batch", { p_batch_id: batch.id, p_version: batch.version, p_item_ids: items.map(({ id }) => id) });
  expect(reply.result).toBe("saved");
  return items.map((item) => reply.entries.find((entry: { itemId: string }) => entry.itemId === item.id).turnId);
}
const ENTRIES = [
  { kind: "payment", newCustomer: "Fatima", newKey: "fatima", amountPaise: 50_000 },
  { kind: "expense", amountPaise: 20_000, category: "materials", item: "thread" },
  { kind: "income", amountPaise: 7_000, item: "scrap" },
];
async function share(turns: string[], more: Record<string, unknown> = {}): Promise<string> {
  const reply = await call(ALICE, "create_share", { p_code: "chitra01", p_purpose: "Loan meeting", p_turn_ids: turns, p_documents: false, p_names: false, p_days: 30, ...more });
  expect(reply.result).toBe("shared");
  return reply.id;
}
const review = (shareId: string, turn: string, outcome: string, note: string | null = null, user = CHITRA) =>
  call(user, "submit_review", { p_share_id: shareId, p_turn_id: turn, p_outcome: outcome, p_note: note });
const open = (shareId: string, turn: string, user = CHITRA) => call(user, "review_entry", { p_share_id: shareId, p_turn_id: turn });

describe("a group reviewer", () => {
  it("sees only what was shared with them, without names, words or documents unless she says so", async () => {
    const [paid, spent, hidden] = await save(ENTRIES);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]).toString("base64");
    await call(ALICE, "add_document", { p_turn_id: spent, p_file_type: "image/png", p_file_base64: png });
    expect(await call(ALICE, "find_reviewer", { p_code: " chitra01 " })).toEqual({ name: "Chitra", group: "Jyothi group" });
    expect(await call(ALICE, "find_reviewer", { p_code: "NOBODY" })).toBeNull();
    const closed = await share([paid!, spent!]);
    const [queued] = await call(CHITRA, "review_queue");
    expect(queued).toMatchObject({ id: closed, purpose: "Loan meeting", entries: 2, waiting: 2, practice: true });
    const seen = await call(CHITRA, "review_share", { p_share_id: closed });
    expect(seen.entries.map(({ turnId }: { turnId: string }) => turnId).toSorted()).toEqual([paid, spent].toSorted());
    expect(JSON.stringify(seen)).not.toMatch(/Fatima|her private words/);
    expect(seen.entries.flatMap(({ documents }: { documents: unknown[] }) => documents)).toEqual([]);
    const { proofs } = await call(ALICE, "entry_detail", { p_turn_id: spent });
    expect(await call(CHITRA, "review_document", { p_share_id: closed, p_evidence_id: proofs[0].id })).toBeNull();

    const wide = await share([spent!, paid!], { p_documents: true, p_names: true });
    expect(JSON.stringify(await call(CHITRA, "review_share", { p_share_id: wide }))).toContain("Fatima");
    expect(await call(CHITRA, "review_document", { p_share_id: wide, p_evidence_id: proofs[0].id })).toEqual({ type: "image/png", base64: png });

    // Nothing else, by any way in.
    expect(await open(closed, hidden!)).toBeNull();
    expect(await call(CHITRA, "entry_detail", { p_turn_id: paid })).toBeNull();
    expect(await call(CHITRA, "document_file", { p_evidence_id: proofs[0].id })).toBeNull();
    expect((await call(CHITRA, "entry_history")).entries).toEqual([]);
    for (const table of ["turns", "customers", "shares", "share_items", "reviews", "statement_rows", "passports", "audit_events", "evidence_records"]) {
      const { rows } = await asUser(pool, CHITRA, (client) => client.query(`select * from public.${table} where user_id = '${ALICE}'`));
      expect(rows, table).toEqual([]);
      await expect(asUser(pool, CHITRA, (client) => client.query(`update public.${table} set user_id = user_id`)), table).rejects.toThrow(/permission denied/);
    }
    // Another reviewer, and a user who is no reviewer, see nothing of it.
    for (const user of [DEEPA, BINDU]) {
      expect(await call(user, "review_queue")).toEqual([]);
      expect(await call(user, "review_share", { p_share_id: wide })).toBeNull();
      expect(await open(wide, paid!, user)).toBeNull();
      expect(await call(user, "review_document", { p_share_id: wide, p_evidence_id: proofs[0].id })).toBeNull();
      expect(await review(wide, paid!, "attested", null, user)).toEqual({ result: "not_found" });
    }
  });

  it("can attest only what they opened, and the last word counts", async () => {
    const [paid, , hidden] = await save(ENTRIES);
    const id = await share([paid!]);
    const levels = async () => (await call(ALICE, "entry_detail", { p_turn_id: paid })).evidence;
    expect(await review(id, paid!, "attested")).toEqual({ result: "open_first" });
    expect(await review(id, hidden!, "attested")).toEqual({ result: "not_found" });
    expect(await open(id, paid!)).toMatchObject({ amountPaise: 50_000, kind: "payment" });
    expect(await review(id, paid!, "attested")).toEqual({ result: "reviewed" });
    expect(await levels()).toEqual(["shg_attested"]);
    expect((await call(CHITRA, "review_queue"))[0]).toMatchObject({ waiting: 0 });

    expect(await review(id, paid!, "clarify")).toEqual({ result: "needs_note" });
    expect(await review(id, paid!, "clarify", "Which order was this for?")).toEqual({ result: "reviewed" });
    expect(await levels()).toEqual([]);
    expect(await call(ALICE, "answer_review", { p_share_id: id, p_turn_id: paid, p_note: "The green blouse" })).toEqual({ result: "answered" });
    expect((await call(CHITRA, "review_queue"))[0]).toMatchObject({ waiting: 1 });
    expect(await call(BINDU, "answer_review", { p_share_id: id, p_turn_id: paid, p_note: "Not mine" })).toEqual({ result: "not_found" });
    expect(await review(id, paid!, "attested")).toEqual({ result: "reviewed" });
    const { reviews } = await call(ALICE, "entry_detail", { p_turn_id: paid });
    expect(reviews.map(({ outcome, by, note }: Record<string, string>) => [outcome, by, note])).toEqual([
      ["attested", "Chitra, Jyothi group", null], ["clarify", "Chitra, Jyothi group", "Which order was this for?"], ["answered", "–", "The green blouse"], ["attested", "Chitra, Jyothi group", null],
    ]);
    await expect(pool.query("update public.reviews set outcome = 'attested'")).rejects.toThrow();
    // Nobody reviews their own records.
    expect(await call(CHITRA, "create_share", { p_code: "CHITRA01", p_purpose: "x", p_turn_ids: [paid], p_documents: false, p_names: false, p_days: 3 })).toEqual({ result: "no_reviewer" });
  });

  it("is shut out as soon as she ends the sharing or its time is over, and the entry cannot be attested after a correction", async () => {
    const [paid, spent] = await save(ENTRIES);
    const id = await share([paid!, spent!]);
    await open(id, paid!);
    await call(ALICE, "reverse_turn", { p_turn_id: paid, p_reason: "mistake", p_balance_paise: null, p_advance_paise: 50_000 });
    expect(await review(id, paid!, "attested")).toEqual({ result: "withdrawn" });
    expect(await call(BINDU, "revoke_share", { p_share_id: id })).toEqual({ result: "not_found" });
    expect(await call(ALICE, "revoke_share", { p_share_id: id })).toEqual({ result: "ended" });
    expect(await call(CHITRA, "review_queue")).toEqual([]);
    expect(await call(CHITRA, "review_share", { p_share_id: id })).toBeNull();
    expect(await open(id, spent!)).toBeNull();
    expect(await review(id, spent!, "attested")).toEqual({ result: "not_found" });

    const later = await share([spent!]);
    await pool.query("update public.shares set expires_on = $1 where id = $2", [addDays(TODAY, -1), later]);
    expect(await call(CHITRA, "review_share", { p_share_id: later })).toBeNull();
    const last = await share([spent!]);
    await pool.query("update private.reviewers set active = false where user_id = $1", [CHITRA]);
    expect(await call(CHITRA, "review_share", { p_share_id: last })).toBeNull();
    expect((await call(CHITRA, "my_role")).reviewer).toBeNull();
    await pool.query("update private.reviewers set active = true where user_id = $1", [CHITRA]);
  });

  it("she can share only confirmed entries of her own", async () => {
    const [paid] = await save(ENTRIES);
    const args = { p_code: "CHITRA01", p_purpose: "x", p_documents: false, p_names: false, p_days: 30 };
    expect(await call(BINDU, "create_share", { ...args, p_turn_ids: [paid] })).toEqual({ result: "not_found" });
    expect(await call(ALICE, "create_share", { ...args, p_turn_ids: [paid], p_days: 400 })).toEqual({ result: "bad_input" });
    expect(await call(ALICE, "create_share", { ...args, p_turn_ids: [paid], p_code: "WRONG" })).toEqual({ result: "no_reviewer" });
  });
});

describe("passports", () => {
  const store = (id: string, more: Record<string, unknown> = {}, user = ALICE) =>
    call(user, "store_passport", { p_id: id, p_payload: '{"a":1}', p_signature: "s".repeat(86), p_key_id: "key1", p_purpose: "lender", p_from: "2026-01-01", p_to: TODAY, p_expires: addDays(TODAY, 90), ...more });
  const check = (id: string) => call(null, "passport_check", { p_id: id });

  it("anyone with the code can check one, and it stops showing figures when it ends", async () => {
    const [one, two, three] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
    expect(await store(one)).toEqual({ result: "stored" });
    expect(await check(one)).toMatchObject({ state: "active", payload: '{"a":1}', keyId: "key1" });
    expect(await store(two)).toEqual({ result: "stored" });
    expect(await check(one)).toMatchObject({ state: "superseded" });
    expect(await call(BINDU, "revoke_passport", { p_id: two })).toEqual({ result: "not_found" });
    expect(await call(ALICE, "revoke_passport", { p_id: two })).toEqual({ result: "ended" });
    expect(await check(two)).toMatchObject({ state: "revoked", payload: null });
    await store(three);
    await pool.query("update public.passports set expires_on = $1 where id = $2", [addDays(TODAY, -1), three]);
    expect(await check(three)).toMatchObject({ state: "expired", payload: null });
    expect(await check(crypto.randomUUID())).toBeNull();
    expect(await call(ALICE, "my_passports")).toHaveLength(3);
    expect(await call(BINDU, "my_passports")).toEqual([]);
    await expect(call(null, "my_passports")).rejects.toThrow(/permission denied/);
  });

  it("waits while an entry in it is flagged as personal", async () => {
    const [paid] = await save(ENTRIES);
    const id = await share([paid!]);
    await open(id, paid!);
    await review(id, paid!, "personal", "This is from her brother");
    expect((await call(ALICE, "passport", { p_from: TODAY, p_to: TODAY })).reviews).toEqual({ attested: 0, clarify: 0, disputed: 0, personal: 1 });
    expect(await store(crypto.randomUUID())).toEqual({ result: "flagged" });
    await call(ALICE, "reverse_turn", { p_turn_id: paid, p_reason: "mistake", p_balance_paise: null, p_advance_paise: 50_000 });
    expect(await store(crypto.randomUUID())).toEqual({ result: "stored" });
  });
});

describe("profile and record of changes", () => {
  it("keeps the business details, and practice records can never become real ones", async () => {
    const profile = { ownerName: "Asha", businessName: "Asha Tailors", language: "kn", businessType: "tailoring", homeBased: true, entryPreference: "assisted", practice: true };
    await call(DEEPA, "save_business", { p_profile: profile });
    expect(await call(DEEPA, "my_profile")).toMatchObject(profile);
    await call(DEEPA, "save_business", { p_profile: { ...profile, practice: false } });
    expect((await call(DEEPA, "my_profile")).practice).toBe(false);
    await call(DEEPA, "save_business", { p_profile: profile });
    await pool.query("insert into public.turns (user_id, input_kind, language, input_text, status, amount_paise) values ($1, 'typed', 'en', 'x', 'cancelled', 1)", [DEEPA]);
    await call(DEEPA, "save_business", { p_profile: { ...profile, practice: false } });
    expect(await call(DEEPA, "my_role")).toMatchObject({ practice: true, reviewer: { code: "DEEPA001" } });
    await pool.query("delete from public.turns where user_id = $1", [DEEPA]);
    await expect(call(DEEPA, "save_business", { p_profile: { ...profile, businessType: "bank" } })).rejects.toThrow();
  });

  it("writes down who did what, for her alone, and nobody can change it", async () => {
    const [paid] = await save(ENTRIES);
    const id = await share([paid!]);
    await open(id, paid!);
    await call(ALICE, "revoke_share", { p_share_id: id });
    const trail = await call(ALICE, "audit_trail");
    expect(trail.map(({ action, mine }: { action: string; mine: boolean }) => [action, mine])).toEqual([["share_ended", true], ["review_opened", false], ["share_made", true]]);
    expect(await call(CHITRA, "audit_trail")).toEqual([]);
    await expect(pool.query("delete from public.audit_events")).rejects.toThrow();
  });
});
