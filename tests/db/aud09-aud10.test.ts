import { readdir, readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { addDays, indiaToday } from "@/lib/dates";
import { kit } from "./kit";
import { ALICE, CHITRA } from "./postgres.mjs";

const read = (path: string) => readFile(new URL(`../../supabase/${path}`, import.meta.url), "utf8");
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString("base64");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]).toString("base64");
const PDF = Buffer.from("%PDF-1.7\n").toString("base64");
const SVG = Buffer.from("<svg onload=alert(1)>").toString("base64");

describe("AUD-09 and AUD-10 hardening (fresh database)", () => {
  let pool: pg.Pool;
  let k: ReturnType<typeof kit>;
  const day = indiaToday();

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: inject("databaseUrl") });
    k = kit(pool);
    await k.call(ALICE, "reset_demo");
    await pool.query(
      "insert into private.reviewers (user_id, name, group_name, code) values ($1, 'Kavya', 'Namma SHG', 'SHG12345') on conflict (user_id) do update set name = excluded.name, group_name = excluded.group_name, active = true",
      [CHITRA],
    );
  });
  afterAll(async () => {
    await pool.query("delete from private.reviewers where user_id = $1", [CHITRA]);
    await pool.end();
  });

  it("AUD-09: owner's answered reply does not clear reviewer's personal flag until reviewer clears it", async () => {
    const saved = await k.post(ALICE, [{ kind: "income", on: day, amountPaise: 50_000, category: "other", item: "scrap" }]);
    const turnId = saved.entries[0].turnId as string;

    const shared = await k.call(ALICE, "create_share", { p_code: "SHG12345", p_purpose: "check", p_turn_ids: [turnId], p_documents: false, p_names: false, p_days: 7 });
    expect(shared.result).toBe("shared");
    const shareId = shared.id as string;

    await k.call(CHITRA, "review_entry", { p_share_id: shareId, p_turn_id: turnId });
    expect((await k.call(CHITRA, "submit_review", { p_share_id: shareId, p_turn_id: turnId, p_outcome: "personal", p_note: "looks personal" })).result).toBe("reviewed");

    // Owner answers the personal flag — flag must remain active in passport() and store_passport().
    expect((await k.call(ALICE, "answer_review", { p_share_id: shareId, p_turn_id: turnId, p_note: "this was shop scrap cloth" })).result).toBe("answered");
    const p1 = await k.call(ALICE, "passport", { p_from: day, p_to: day });
    expect(p1.reviews.personal).toBe(1);
    const sp1 = await k.call(ALICE, "store_passport", { p_id: crypto.randomUUID(), p_payload: "{}", p_signature: "a".repeat(64), p_key_id: "key1", p_purpose: "group", p_from: day, p_to: day, p_expires: addDays(day, 30) });
    expect(sp1.result).toBe("flagged");

    // Only when the reviewer re-reviews as attested is the flag cleared.
    expect((await k.call(CHITRA, "submit_review", { p_share_id: shareId, p_turn_id: turnId, p_outcome: "attested", p_note: "confirmed business" })).result).toBe("reviewed");
    const p2 = await k.call(ALICE, "passport", { p_from: day, p_to: day });
    expect(p2.reviews.personal).toBe(0);
    expect(p2.reviews.attested).toBe(1);
  });

  it("AUD-10: add_document rejects empty, invalid, and signature-mismatched files while accepting valid JPEG, PNG, and PDF", async () => {
    const saved = await k.post(ALICE, [{ kind: "expense", on: day, amountPaise: 10_000, category: "materials", item: "thread" }]);
    const turnId = saved.entries[0].turnId as string;

    expect((await k.call(ALICE, "add_document", { p_turn_id: turnId, p_file_type: "image/jpeg", p_file_base64: "" })).result).toBe("bad_file");
    expect((await k.call(ALICE, "add_document", { p_turn_id: turnId, p_file_type: "image/jpeg", p_file_base64: "%%%not-base64%%%" })).result).toBe("bad_file");
    expect((await k.call(ALICE, "add_document", { p_turn_id: turnId, p_file_type: "image/jpeg", p_file_base64: SVG })).result).toBe("bad_file");
    expect((await k.call(ALICE, "add_document", { p_turn_id: turnId, p_file_type: "image/png", p_file_base64: JPEG })).result).toBe("bad_file");
    expect((await k.call(ALICE, "add_document", { p_turn_id: turnId, p_file_type: "application/pdf", p_file_base64: PNG })).result).toBe("bad_file");
    expect((await k.call(ALICE, "add_document", { p_turn_id: turnId, p_file_type: "image/svg+xml", p_file_base64: SVG })).result).toBe("bad_file");

    expect((await k.call(ALICE, "add_document", { p_turn_id: turnId, p_file_type: "image/jpeg", p_file_base64: JPEG })).result).toBe("added");
    expect((await k.call(ALICE, "add_document", { p_turn_id: turnId, p_file_type: "image/png", p_file_base64: PNG })).result).toBe("added");
    expect((await k.call(ALICE, "add_document", { p_turn_id: turnId, p_file_type: "application/pdf", p_file_base64: PDF })).result).toBe("added");

    await expect(
      pool.query("insert into public.evidence_records (user_id, turn_id, level, added_by, file_type, file) values ($1, $2, 'document_supported', $1, 'image/jpeg', ''::bytea)", [ALICE, turnId]),
    ).rejects.toThrow(/evidence_file_not_empty/);
  });
});

it("AUD-09 and AUD-10 hardening upgrades cleanly from repaired migration 6 and verify.sql passes 23/23", async () => {
  const url = inject("databaseUrl");
  const server = new pg.Client(url);
  await server.connect();
  await server.query("drop database if exists aud09_upgrade");
  await server.query("create database aud09_upgrade");
  const pool = new pg.Pool({ connectionString: url.replace(/\/postgres$/, "/aud09_upgrade") });
  try {
    await pool.query((await readFile(new URL("./supabase-stub.sql", import.meta.url), "utf8")).replaceAll(/^create role .*$/gm, ""));
    const files = (await readdir(new URL("../../supabase/migrations/", import.meta.url))).toSorted();
    expect(files.length).toBeGreaterThanOrEqual(7);
    expect(files[6]).toBe("20261231090000_aud09_aud10_hardening.sql");
    for (const file of files.slice(0, 6)) await pool.query(await read(`migrations/${file}`));
    await pool.query("insert into auth.users (id) values ($1), ($2)", [ALICE, CHITRA]);
    await pool.query("insert into private.reviewers (user_id, name, group_name, code) values ($1, 'Kavya', 'Namma SHG', 'SHG12345')", [CHITRA]);
    const k = kit(pool);
    const day = indiaToday();

    // Create an entry with a personal flag already answered BEFORE migration 7.
    const saved = await k.post(ALICE, [{ kind: "income", on: day, amountPaise: 40_000, category: "other", item: "scrap" }]);
    const turnId = saved.entries[0].turnId as string;
    const shared = await k.call(ALICE, "create_share", { p_code: "SHG12345", p_purpose: "check", p_turn_ids: [turnId], p_documents: false, p_names: false, p_days: 7 });
    await k.call(CHITRA, "review_entry", { p_share_id: shared.id, p_turn_id: turnId });
    await k.call(CHITRA, "submit_review", { p_share_id: shared.id, p_turn_id: turnId, p_outcome: "personal", p_note: "looks personal" });
    await k.call(ALICE, "answer_review", { p_share_id: shared.id, p_turn_id: turnId, p_note: "it was business" });
    expect((await k.call(ALICE, "passport", { p_from: day, p_to: day })).reviews.personal).toBe(0);

    // Apply migration 7 on top of migration 6.
    await pool.query(await read(`migrations/${files[6]}`));
    expect((await k.call(ALICE, "passport", { p_from: day, p_to: day })).reviews.personal).toBe(1);
    expect((await k.call(ALICE, "add_document", { p_turn_id: turnId, p_file_type: "image/jpeg", p_file_base64: "" })).result).toBe("bad_file");

    const checks = (await pool.query(await read("verify.sql"))).rows as { n: number; what: string; result: string }[];
    expect(checks).toHaveLength(23);
    expect(checks.filter(({ result }) => result !== "PASS")).toEqual([]);
  } finally {
    await pool.end();
    await server.query("drop database if exists aud09_upgrade with (force)");
    await server.end();
  }
});
