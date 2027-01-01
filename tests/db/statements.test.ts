// Price list, statements, matching and analysis against a real PostgreSQL server. The CSV is read and the
// suggestions are made by the app's own code, and the database saves what she decides.
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest";
import { earlierRange } from "@/lib/analysis";
import { addDays, indiaToday, type Day } from "@/lib/dates";
import { suggest, type Candidate } from "@/lib/matching";
import { readStatement, type Statement } from "@/lib/statement";
import { ALICE, asUser, BINDU, rpc } from "./postgres.mjs";

let pool: pg.Pool;
beforeAll(() => void (pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: 25 })));
afterAll(() => pool.end());
const call = (user: string | null, name: string, args?: Record<string, unknown>) => asUser(pool, user, (client) => rpc(client, name, args));
beforeEach(async () => {
  await call(ALICE, "reset_demo");
  await call(BINDU, "reset_demo");
});

const TODAY = indiaToday();
const HASH = "a".repeat(64);
const id = () => crypto.randomUUID();
const report = (from: Day = TODAY, to: Day = TODAY, user = ALICE) => call(user, "business_report", { p_from: from, p_to: to });
const analysis = (from: Day = TODAY, to: Day = TODAY, user = ALICE) => call(user, "business_analytics", { p_from: from, p_to: to });

const POST = { on: TODAY, amountPaise: null, item: null, customerId: null, newCustomer: null, newKey: null, aliases: [], remember: null, orderId: null, forItem: null, restAsAdvance: false, dueOn: null, method: null, category: null };
type Post = Record<string, unknown>;
/** Saves entries the way the review list does. */
async function save(posts: Post[], user = ALICE) {
  const list = posts.map((post) => ({ id: (post.id as string) ?? id(), said: "", inputKind: "typed", event: {}, picks: {}, forItem: null, post: { ...POST, ...post, id: undefined } }));
  const batch = await call(user, "save_batch", { p_batch_id: null, p_version: null, p_language: "en", p_items: list });
  const reply = await call(user, "confirm_batch", { p_batch_id: batch.id, p_version: batch.version, p_item_ids: list.map((one) => one.id) });
  expect(reply.result).toBe("saved");
  return reply.entries as { itemId: string; turnId: string; customerId: string; orderId: string; amountPaise: number }[];
}
const order = (name: string, what: string, amountPaise: number, more: Post = {}) => ({ kind: "order", newCustomer: name, newKey: name.toLowerCase(), item: what, amountPaise, ...more });
async function reverse(turn: string, user = ALICE) {
  const entry = await call(user, "saved_entry", { p_turn_id: turn });
  return call(user, "reverse_turn", { p_turn_id: turn, p_reason: "mistake", p_balance_paise: entry.balanceBeforePaise, p_advance_paise: entry.advanceBeforePaise });
}

async function item(name: string, pricePaise: number, more: Record<string, unknown> = {}, itemId: string | null = null, user = ALICE) {
  const reply = await call(user, "save_catalogue_item", { p_id: itemId, p_item: { name, kind: "service", unit: "piece", category: null, otherNames: null, active: true, pricePaise, from: TODAY, ...more } });
  expect(reply.result).toBe("saved");
  return reply.id as string;
}
/** Rows as they come out of the CSV reader. */
function read(lines: string[]): Statement {
  const statement = readStatement(["Date,Narration,Ref No,Debit,Credit", ...lines].join("\n"), { today: TODAY });
  if ("problem" in statement) throw new Error(statement.problem);
  expect(statement.needs).toEqual([]);
  return statement;
}
const load = (lines: string[], user = ALICE) => {
  const { rows, skipped } = read(lines);
  return call(user, "import_statement", { p_file: { source: "upi", name: "test.csv", hash: HASH, mapping: {} }, p_rows: rows.map((row) => ({ ...row, twin: undefined })), p_skipped: skipped, p_agreed: true });
};
const book = (view = "todo", user = ALICE) => call(user, "statement_book", { p_view: view });
async function only() {
  const { rows } = await book();
  expect(rows).toHaveLength(1);
  return rows[0].id as string;
}
async function candidates(rowId: string): Promise<Candidate[]> {
  const context = await call(ALICE, "match_context", { p_row_id: rowId });
  return suggest(context.row, context);
}
const decide = (rowId: string, choice: Record<string, unknown>, user = ALICE) => call(user, "decide_row", { p_row_id: rowId, p_choice: { language: "en", ...choice } });
const payment = (post: Post) => ({ id: id(), post: { ...POST, kind: "payment", ...post } });

describe("price list", () => {
  it("keeps every price with its day, and an order keeps the price of its own day", async () => {
    const blouse = await item("Blouse stitching", 200_000, { from: addDays(TODAY, -100) });
    await item("Blouse stitching", 250_000, { from: addDays(TODAY, -10) }, blouse);
    await item("Blouse stitching", 300_000, { from: addDays(TODAY, 10) }, blouse);
    const [listed] = await call(ALICE, "catalogue");
    expect(listed).toMatchObject({ name: "Blouse stitching", pricePaise: 250_000 });
    expect(listed.prices.map(({ paise }: { paise: number }) => paise)).toEqual([300_000, 250_000, 200_000]);
    for (const [days, paise] of [[-101, null], [-100, 200_000], [-11, 200_000], [-10, 250_000], [0, 250_000]] as const) {
      expect(await call(ALICE, "price_on", { p_item_id: blouse, p_on: addDays(TODAY, days) })).toBe(paise);
    }
    const [old] = await save([order("Meena", "Blouse stitching", 190_000, { on: addDays(TODAY, -50), catalogueItemId: blouse, quantityMilli: 1000 })]);
    expect(await call(ALICE, "entry_detail", { p_turn_id: old!.turnId })).toMatchObject({ quantityMilli: 1000, listed: { name: "Blouse stitching", unit: "piece", pricePaise: 200_000 }, amountPaise: 190_000 });
    await expect(pool.query("update public.catalogue_prices set price_paise = 1")).rejects.toThrow();
  });

  it("a price listed today is offered for older money, marked as later (FIN-13)", async () => {
    await item("Zip repair", 9_000);
    await load([`${addDays(TODAY, -3)},UPI/CR/412345678901/SHAKER/YESB,412345678901,,90`]);
    expect((await candidates(await only()))[0]).toMatchObject({ what: "sale", strength: "weak", doubts: ["price_later", "only_amount"] });
  });

  it("refuses the same name twice, a wrong unit and an item of someone else", async () => {
    const blouse = await item("Blouse", 100_000);
    expect(await call(ALICE, "save_catalogue_item", { p_id: null, p_item: { name: " blouse ", kind: "service", unit: "piece", pricePaise: 1 } })).toEqual({ result: "exists" });
    await expect(call(ALICE, "save_catalogue_item", { p_id: null, p_item: { name: "X", kind: "service", unit: "box", pricePaise: 1 } })).rejects.toThrow();
    expect(await call(BINDU, "save_catalogue_item", { p_id: blouse, p_item: { name: "Mine", kind: "service", unit: "piece", pricePaise: 1 } })).toEqual({ result: "not_found" });
    expect(await call(BINDU, "catalogue")).toEqual([]);
    const batch = await call(BINDU, "save_batch", { p_batch_id: null, p_version: null, p_language: "en", p_items: [{ id: ALICE, said: "", inputKind: "typed", post: { ...POST, ...order("A", "B", 100), catalogueItemId: blouse } }] });
    expect(await call(BINDU, "confirm_batch", { p_batch_id: batch.id, p_version: batch.version, p_item_ids: [ALICE] })).toMatchObject({ result: "refused", why: "not_found" });
  });
});

describe("importing a statement", () => {
  const FILE = ["05/12/2026,UPI/CR/412345678901/SHAKER/YESB,412345678901,,90.00", "06/12/2026,UPI/DR/412345678902/MOTHER/SBIN,412345678902,2000.00,", "18/12/2026,Cash deposit,,,\"1,250.50\"", "18/12/2026,Cash deposit,,,\"1,250.50\""];

  it("needs her consent, keeps the reference, the file and the line, and changes no report", async () => {
    const before = [await report("2026-12-01", TODAY), await analysis("2026-12-01", TODAY)];
    const { rows } = read(FILE);
    expect(await call(ALICE, "import_statement", { p_file: { source: "bank", name: "a.csv", hash: HASH, mapping: {} }, p_rows: rows, p_skipped: [], p_agreed: false })).toEqual({ result: "no_consent" });
    expect(await load(FILE)).toMatchObject({ result: "imported", new: 4, duplicates: 0 });
    const { counts, rows: shown, imports } = await book();
    expect(counts).toEqual({ todo: 4, business: 0, private: 0, all: 4 });
    expect(shown.find((row: { amountPaise: number }) => row.amountPaise === 9_000)).toMatchObject({ counterparty: "SHAKER", direction: "in", reference: "412345678901", on: "2026-12-05", state: "open", source: "upi", fileName: "test.csv", line: 2 });
    expect(imports).toMatchObject([{ fileName: "test.csv", new: 4, duplicates: 0, skipped: 0, removedAt: null }]);
    expect(await report("2026-12-01", TODAY)).toEqual(before[0]);
    expect(await analysis("2026-12-01", TODAY)).toMatchObject({ salesPaise: 0, bank: { undecidedIn: 3, undecidedInPaise: 259_100, undecidedOut: 1, undecidedOutPaise: 200_000, matched: 0 } });
  });

  it("finds the same file, and the same payment in another file, again (cases 9 and 10)", async () => {
    await load(FILE);
    expect(await load(FILE)).toMatchObject({ new: 0, duplicates: 4 });
    // The bank writes the same UPI payment differently. Its reference and amount say that it is the same.
    expect(await load(["2026-12-05,SHAKER PAYMENT RECEIVED,412345678901,,90", "2026-12-07,New one,412345678999,,90"])).toMatchObject({ new: 1, duplicates: 1 });
    expect((await book()).counts.all).toBe(5);
    expect(await call(ALICE, "known_rows", { p_fingerprints: read(FILE).rows.map(({ fingerprint }) => fingerprint) })).toHaveLength(4);
    expect(await call(BINDU, "known_rows", { p_fingerprints: read(FILE).rows.map(({ fingerprint }) => fingerprint) })).toEqual([]);
  });

  it("two imports at the same moment save each row once", async () => {
    const replies = await Promise.all([load(FILE), load(FILE), load(FILE)]);
    expect(replies.reduce((sum, reply) => sum + reply.new, 0)).toBe(4);
    expect((await book()).counts.all).toBe(4);
  });

  it("removing a file takes only undecided and private rows out", async () => {
    const { id: file } = await load(FILE);
    const shaker = (await book()).rows.find((row: { amountPaise: number }) => row.amountPaise === 9_000).id;
    expect(await decide(shaker, { do: "record", items: [{ id: id(), post: { ...POST, kind: "income", item: "Scrap cloth" } }] })).toMatchObject({ result: "done" });
    expect(await call(BINDU, "remove_import", { p_import_id: file })).toEqual({ result: "not_found" });
    expect(await call(ALICE, "remove_import", { p_import_id: file })).toEqual({ result: "removed", rows: 3, kept: 1 });
    expect((await report("2026-12-05", "2026-12-05")).incomePaise).toBe(9_000);
  });
});

describe("deciding about a movement of money", () => {
  const SHAKER = [`${TODAY},UPI/CR/412345678901/SHAKER/YESB,412345678901,,90.00`];

  it("₹90 from Shaker is nothing until she says what it is, and every decision can be changed (cases 15 to 22)", async () => {
    await load(SHAKER);
    const row = await only();
    const nothing = await report();
    expect(await candidates(row)).toEqual([]);
    for (const state of ["later", "unknown"]) {
      expect(await decide(row, { do: "set", state })).toEqual({ result: "done" });
      expect((await book()).counts).toMatchObject({ todo: 1, private: 0 });
      expect((await analysis()).bank).toMatchObject({ undecidedIn: 1, undecidedInPaise: 9_000 });
      expect(await report()).toEqual(nothing);
    }
    for (const state of ["personal", "household", "excluded"]) {
      expect(await decide(row, { do: "set", state })).toEqual({ result: "done" });
      expect((await book()).counts).toMatchObject({ todo: 0, private: 1, all: 1 });
      expect((await analysis()).bank).toMatchObject({ undecidedIn: 0, [state]: 1 });
      expect(await report()).toEqual(nothing);
    }
    // Now she remembers that it was a sale.
    const items = [{ id: id(), post: { ...POST, ...order("Shaker", "Hemming", 9_000) } }, payment({ newCustomer: "Shaker", newKey: "shaker", forItem: "" })];
    (items[1]!.post as Post).forItem = items[0]!.id;
    const done = await decide(row, { do: "record", items });
    expect(done.result).toBe("done");
    expect(await report()).toMatchObject({ receivedPaise: 9_000, orderValuePaise: 9_000, duePaise: 0 });
    expect(await call(ALICE, "entry_detail", { p_turn_id: done.turnId })).toMatchObject({ evidence: ["reconciled"], method: "upi", inputKind: "statement", matched: { rowId: row, reference: "412345678901" } });
    // Twice counts once, and an entry from a statement has to be taken back itself.
    expect(await decide(row, { do: "record", items })).toEqual({ result: "already", turnId: done.turnId });
    expect(await decide(row, { do: "set", state: "personal" })).toEqual({ result: "take_back_first", turnId: done.turnId });
    expect((await reverse(done.turnId)).result).toBe("reversed");
    expect(await report()).toMatchObject({ receivedPaise: 0 });
    expect((await book()).counts).toMatchObject({ todo: 1, business: 0 });
    expect(await decide(row, { do: "set", state: "personal" })).toEqual({ result: "done" });
    const { history } = await call(ALICE, "match_context", { p_row_id: row });
    expect(history.map(({ action, state }: { action: string; state: string }) => [action, state])).toEqual([
      ["row_decided", "later"], ["row_decided", "unknown"], ["row_decided", "personal"], ["row_decided", "household"], ["row_decided", "excluded"], ["row_recorded", "business"], ["match_undone", "open"], ["row_decided", "personal"],
    ]);
  });

  it("links a payment she had written down, once, without adding money (cases 1, 23)", async () => {
    const entries = await save([order("Shaker", "Hemming", 9_000), { ...payment({ newCustomer: "Shaker", newKey: "shaker", method: "upi", amountPaise: 9_000 }).post }]);
    await load([...SHAKER, `${TODAY},UPI/CR/412345678902/SHAKER/YESB,412345678902,,90.00`]);
    const before = await report();
    const [one, two] = (await book()).rows.map(({ id: rowId }: { id: string }) => rowId);
    const [best] = await candidates(one);
    expect(best).toMatchObject({ what: "entry", turnId: entries[1]!.turnId, strength: "likely" });
    // Both rows at the same moment want the same entry.
    const replies = await Promise.all([one, two].map((row) => decide(row, { do: "link", turnId: best!.turnId })));
    expect(replies.map(({ result }) => result).toSorted()).toEqual(["done", "entry_taken"]);
    expect(await report()).toEqual(before);
    expect((await call(ALICE, "passport", { p_from: TODAY, p_to: TODAY }))).toMatchObject({ evidence: { reconciled: 1 }, receivedSupport: { self_reported: 0, reconciled: 9_000 } });
    // Undone: the entry stays, the proof goes.
    const linked = replies[0].result === "done" ? one : two;
    expect(await decide(linked, { do: "set", state: "open" })).toEqual({ result: "done" });
    expect(await report()).toEqual(before);
    expect((await call(ALICE, "entry_detail", { p_turn_id: best!.turnId })).evidence).toEqual([]);
  });

  it("refuses a link with another amount, the wrong direction or another person's entry (case 5)", async () => {
    const [mine] = await save([{ kind: "expense", amountPaise: 9_000, category: "materials", item: "thread" }]);
    const [other] = await save([{ kind: "income", amountPaise: 9_000, item: "scrap" }], BINDU);
    const [less] = await save([{ kind: "income", amountPaise: 8_000, item: "scrap" }]);
    await load(SHAKER);
    const row = await only();
    for (const turnId of [mine!.turnId, other!.turnId, less!.turnId, id()]) expect(await decide(row, { do: "link", turnId })).toEqual({ result: "bad_match" });
    expect(await decide(row, { do: "record", items: [{ id: id(), post: { ...POST, kind: "expense", category: "materials", item: "x" } }] })).toEqual({ result: "bad_match" });
    expect(await decide(row, { do: "link", turnId: other!.turnId }, BINDU)).toEqual({ result: "not_found" });
    expect(await call(BINDU, "match_context", { p_row_id: row })).toBeNull();
    expect((await book()).counts.todo).toBe(1);
  });

  it("puts part of an order, several payments and too much money where they belong (cases 6, 7, 8)", async () => {
    const [made] = await save([order("Meena", "Lehenga", 500_000)]);
    await load([`${TODAY},UPI/CR/412345670001/MEENA/YESB,412345670001,,2000`, `${TODAY},UPI/CR/412345670002/MEENA/YESB,412345670002,,1000`, `${TODAY},UPI/CR/412345670003/MEENA/YESB,412345670003,,2500`]);
    const { rows } = await book();
    const row = (paise: number) => rows.find(({ amountPaise }: { amountPaise: number }) => amountPaise === paise).id as string;
    const [part] = await candidates(row(200_000));
    expect(part).toMatchObject({ what: "order", orderId: made!.orderId, balancePaise: 500_000, restPaise: 0 });
    expect(part!.reasons).toContain("part_of_balance");
    const pay = (rowId: string, rest = false) => decide(rowId, { do: "record", items: [payment({ customerId: made!.customerId, orderId: made!.orderId, restAsAdvance: rest })] });
    expect((await pay(row(200_000))).result).toBe("done");
    expect((await pay(row(100_000))).result).toBe("done");
    expect(await report()).toMatchObject({ receivedPaise: 300_000, duePaise: 200_000 });
    // 2,500 on the 2,000 that is left. Without her word about the rest, nothing is saved.
    expect(await pay(row(250_000))).toMatchObject({ result: "refused" });
    expect(await report()).toMatchObject({ receivedPaise: 300_000, duePaise: 200_000 });
    expect((await candidates(row(250_000)))[0]).toMatchObject({ restPaise: 50_000 });
    expect((await pay(row(250_000), true)).result).toBe("done");
    expect(await report()).toMatchObject({ receivedPaise: 550_000, duePaise: 0, orderValuePaise: 500_000 });
    expect(await call(ALICE, "customer_detail", { p_customer_id: made!.customerId })).toMatchObject({ duePaise: 0, advancePaise: 50_000 });
  });

  it("money paid ahead, money out, and a refund (cases 7, 11, 19)", async () => {
    const [made, paid] = await save([order("Meena", "Blouse", 80_000, { id: BINDU }), payment({ forItem: BINDU, newCustomer: "Meena", newKey: "meena", amountPaise: 80_000, method: "cash" }).post]);
    await load([`${TODAY},UPI/CR/412345670001/MEENA/YESB,412345670001,,300`, `${TODAY},UPI/DR/412345670002/MEENA/YESB,412345670002,300,`, `${TODAY},UPI/DR/412345670003/THREAD SHOP/YESB,412345670003,250,`]);
    const { rows } = await book();
    const row = (name: string, direction: string) => rows.find((one: { counterparty: string; direction: string }) => one.counterparty === name && one.direction === direction).id as string;
    expect((await decide(row("MEENA", "in"), { do: "record", items: [payment({ customerId: made!.customerId })] })).result).toBe("done");
    expect((await call(ALICE, "customer_detail", { p_customer_id: made!.customerId })).advancePaise).toBe(30_000);
    expect((await decide(row("MEENA", "out"), { do: "record", items: [{ id: id(), post: { ...POST, kind: "refund", customerId: made!.customerId } }] })).result).toBe("done");
    expect((await decide(row("THREAD SHOP", "out"), { do: "record", items: [{ id: id(), post: { ...POST, kind: "expense", category: "materials", item: "thread" } }] })).result).toBe("done");
    expect(await report()).toMatchObject({ receivedPaise: 110_000, refundPaise: 30_000, expensePaise: 25_000 });
    // The cash payment counts, and says itself that no bank stands behind it (case 14).
    expect((await call(ALICE, "entry_detail", { p_turn_id: paid!.turnId })).evidence).toEqual([]);
    expect((await call(ALICE, "business_analytics", { p_from: TODAY, p_to: TODAY })).methods).toEqual([{ method: "cash", count: 1, paise: 80_000 }, { method: "upi", count: 1, paise: 30_000 }]);
  });

  it("a rejected suggestion does not come back, and the price of the day is the one compared (cases 1, 2, 4, 13)", async () => {
    const blouse = await item("Blouse stitching", 250_000, { from: addDays(TODAY, -100) });
    const saree = await item("Saree finishing", 250_000, { from: addDays(TODAY, -100) });
    await item("Blouse stitching", 300_000, { from: addDays(TODAY, -5) }, blouse);
    await load([`${addDays(TODAY, -20)},Payment,412345670001,,2500`, `${TODAY},Payment,412345670002,,2500`]);
    const { rows } = await book();
    const [now, before] = rows.map(({ id: rowId }: { id: string }) => rowId);
    expect((await candidates(now)).map(({ listedId }) => listedId)).toEqual([saree]);
    const both = await candidates(before);
    expect(both.map(({ listedId }) => listedId).toSorted()).toEqual([blouse, saree].toSorted());
    expect(both.every(({ strength, doubts }) => strength === "weak" && doubts.includes("several_fit") && doubts.includes("only_amount"))).toBe(true);
    expect(await decide(before, { do: "reject", target: `sale:${blouse}` })).toEqual({ result: "done" });
    expect((await candidates(before)).map(({ listedId }) => listedId)).toEqual([saree]);
    expect((await book()).counts.todo).toBe(2);
  });

  it("ten taps at the same moment save one payment", async () => {
    const [made] = await save([order("Shaker", "Hemming", 9_000)]);
    await load(SHAKER);
    const row = await only();
    const replies = await Promise.all(Array.from({ length: 10 }, () => decide(row, { do: "record", items: [payment({ customerId: made!.customerId, orderId: made!.orderId })] })));
    expect(replies.filter(({ result }) => result === "done")).toHaveLength(1);
    expect(replies.filter(({ result }) => result === "already")).toHaveLength(9);
    expect(await report()).toMatchObject({ receivedPaise: 9_000, duePaise: 0 });
  });

  it("deciding and taking back at the same moment never blocks each other for good", async () => {
    const [made] = await save([order("Shaker", "Hemming", 900_000)]);
    await load(Array.from({ length: 8 }, (_, n) => `${TODAY},UPI/CR/41234567800${n}/SHAKER/YESB,41234567800${n},,90`));
    const rows: string[] = (await book()).rows.map(({ id: rowId }: { id: string }) => rowId);
    const done = await Promise.all(rows.map((row) => decide(row, { do: "record", items: [payment({ customerId: made!.customerId, orderId: made!.orderId })] })));
    expect(done.map(({ result }) => result)).toEqual(rows.map(() => "done"));
    await Promise.all(done.flatMap(({ turnId }, at) => [reverse(turnId), decide(rows[at]!, { do: "set", state: "personal" })]));
    const { receivedPaise } = await report();
    expect(receivedPaise).toBe(9_000 * (await book("business")).counts.business);
  });
});

describe("a bill with its photo", () => {
  it("saves the expense and the document together, once", async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]).toString("base64");
    const args = { p_item_id: id(), p_language: "en", p_post: { ...POST, kind: "expense", category: "materials", item: "Cloth", amountPaise: 45_050 }, p_file_type: "image/png", p_file_base64: png };
    const [one, two] = await Promise.all([call(ALICE, "record_expense", args), call(ALICE, "record_expense", args)]);
    expect(one).toEqual({ result: "saved", turnId: two.turnId });
    expect(await report()).toMatchObject({ expensePaise: 45_050, expenseCount: 1 });
    expect(await call(ALICE, "entry_detail", { p_turn_id: one.turnId })).toMatchObject({ evidence: ["document_supported"], inputKind: "photo" });
    await expect(call(ALICE, "record_expense", { ...args, p_item_id: id(), p_post: { ...POST, kind: "income", amountPaise: 5 } })).rejects.toThrow();
  });
});

describe("analysis", () => {
  it("agrees with sums worked out by hand, over two periods (cases 28, 29, 30)", async () => {
    const blouse = await item("Blouse stitching", 250_000, { category: "Stitching", from: "2026-01-01" });
    const pickle = await item("Mango pickle", 25_050, { kind: "product", unit: "kg", category: "Food", from: "2026-01-01" });
    const sale = (name: string, listed: string | undefined, what: string, on: Day, paise: number, milli = 1000) => order(name, what, paise, { on, catalogueItemId: listed ?? null, quantityMilli: milli });
    const made = await save([
      sale("Meena", blouse, "Blouse stitching", "2026-10-05", 250_000),
      sale("Fatima", pickle, "Mango pickle", "2026-10-31", 62_625, 2_500),
      sale("Meena", blouse, "Blouse stitching", "2026-11-01", 500_000, 2_000),
      sale("Asha", blouse, "Blouse stitching", "2026-11-30", 250_000),
      sale("Fatima", pickle, "Mango pickle", "2026-11-10", 25_050),
      sale("Fatima", undefined, "Falls", "2026-11-10", 3_333),
      { kind: "expense", on: "2026-11-12", amountPaise: 10_001, category: "materials", item: "thread" },
    ]);
    await save([payment({ customerId: made[2]!.customerId, orderId: made[2]!.orderId, amountPaise: 100_001, on: "2026-11-02", method: "cash" }).post, payment({ customerId: made[4]!.customerId, orderId: made[4]!.orderId, amountPaise: 25_050, on: "2026-11-11", method: "upi" }).post]);
    const november = await analysis("2026-11-01", "2026-11-30");
    expect(november).toMatchObject({ salesPaise: 778_383, orderCount: 4, averagePaise: 194_595, step: "day" });
    expect(november.items).toEqual([
      { id: blouse, name: "Blouse stitching", kind: "service", unit: "piece", category: "Stitching", orders: 2, quantityMilli: 3_000, paise: 750_000 },
      { id: pickle, name: "Mango pickle", kind: "product", unit: "kg", category: "Food", orders: 1, quantityMilli: 1_000, paise: 25_050 },
      { id: null, name: "Falls", kind: null, unit: null, category: null, orders: 1, quantityMilli: 1_000, paise: 3_333 },
    ]);
    expect(november.categories).toEqual([{ name: "Stitching", orders: 2, paise: 750_000 }, { name: "Food", orders: 1, paise: 25_050 }, { name: null, orders: 1, paise: 3_333 }]);
    expect(november.methods).toEqual([{ method: "cash", count: 1, paise: 100_001 }, { method: "upi", count: 1, paise: 25_050 }]);
    expect(november.trend).toHaveLength(30);
    const sum = (key: string, list = november.trend) => list.reduce((total: number, slot: Record<string, number>) => total + slot[key]!, 0);
    expect([sum("salesPaise"), sum("receivedPaise"), sum("expensePaise")]).toEqual([778_383, 125_051, 10_001]);
    const before = earlierRange({ from: "2026-11-01", to: "2026-11-30" });
    expect(before).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(await analysis(before.from, before.to)).toMatchObject({ salesPaise: 312_625, orderCount: 2, averagePaise: 156_312 });
    // Weeks and months together give the same total, and the edges stay inside.
    const year = await analysis("2026-10-05", "2026-11-30");
    expect([year.step, year.trend[0].from, year.trend.at(-1).to, sum("salesPaise", year.trend)]).toEqual(["week", "2026-10-05", "2026-11-30", 1_091_008]);
    expect((await analysis("2026-01-01", "2026-12-31")).step).toBe("month");
    // A cancelled order is no sale.
    await save([{ kind: "order_cancel", customerId: made[3]!.customerId, orderId: made[3]!.orderId, on: "2026-11-30" }]);
    expect(await analysis("2026-11-01", "2026-11-30")).toMatchObject({ salesPaise: 528_383, orderCount: 3 });
    expect(await analysis("2026-11-01", "2026-11-30", BINDU)).toMatchObject({ salesPaise: 0, orderCount: 0, averagePaise: null, items: [] });
  });
});

describe("reversal evidence transparency and passport undecided summary", () => {
  it("runs the full ₹1,200 order -> ₹300 advance -> ₹500 UPI matched -> reverse -> ₹900 balance + historical match preserved + line reused", async () => {
    // 1. Create an order worth ₹1,200
    const [ord] = await save([order("Kavya", "Bridal blouse", 120_000)]);
    // 2. Record an advance of ₹300 applied to the order
    await save([payment({ customerId: ord!.customerId, orderId: ord!.orderId, amountPaise: 30_000, method: "cash" }).post]);
    // 3. Import a synthetic UPI payment of ₹500 and another undecided ₹450 line
    await load([
      `${TODAY},UPI/CR/500000000001/SHAKER/YESB,500000000001,,500.00`,
      `${TODAY},UPI/CR/450000000002/UNKNOWN/YESB,450000000002,,450.00`,
    ]);
    const todo = (await book("todo")).rows as { id: string; amountPaise: number; reference: string }[];
    const row500 = todo.find((r) => r.amountPaise === 50_000)!;
    // 4. Record and link the ₹500 payment to the order & match it to the statement line
    const matched = await decide(row500.id, { do: "record", items: [payment({ customerId: ord!.customerId, orderId: ord!.orderId, amountPaise: 50_000, method: "upi" })] });
    expect(matched.result).toBe("done");
    const payTurnId = matched.turnId as string;

    // 5. Remaining balance on Kavya's order must be ₹400; passport must show 1 undecided ₹450 row excluded from received totals
    expect((await call(ALICE, "customer_detail", { p_customer_id: ord!.customerId })).duePaise).toBe(40_000);
    const pBefore = await call(ALICE, "passport", { p_from: TODAY, p_to: TODAY });
    expect(pBefore.undecided).toEqual({ count: 1, amountPaise: 45_000 });
    expect(pBefore.report.receivedPaise).toBe(80_000);

    // 6. Reverse the ₹500 payment
    const rev = await reverse(payTurnId);
    expect(rev.result).toBe("reversed");

    // 7. Remaining balance becomes ₹900 (₹1,200 - ₹300)
    const detail = await call(ALICE, "entry_detail", { p_turn_id: payTurnId });
    expect(detail.reversed).toMatchObject({ reason: "mistake" });
    // 8. Active match is cleared; 9. historical match is preserved as undone
    expect(detail.matched).toBeNull();
    expect(detail.undoneMatches).toHaveLength(1);
    expect(detail.undoneMatches[0]).toMatchObject({
      rowId: row500.id,
      reference: "500000000001",
      amountPaise: 50_000,
    });
    expect(detail.undoneMatches[0].voidedAt).toBeTruthy();

    // Order balance is ₹900 (₹1,200 - ₹300)
    const cust = await call(ALICE, "customer_detail", { p_customer_id: ord!.customerId });
    expect(cust.duePaise).toBe(90_000);

    // 10. Statement line is open again and undecided summary now reflects BOTH ₹500 and ₹450 = ₹950
    const pAfter = await call(ALICE, "passport", { p_from: TODAY, p_to: TODAY });
    expect(pAfter.undecided).toEqual({ count: 2, amountPaise: 95_000 });

    // Reusing the released statement line on a new payment keeps the old reversed entry's undone match intact
    const rematch = await decide(row500.id, { do: "record", items: [payment({ customerId: ord!.customerId, orderId: ord!.orderId, amountPaise: 50_000, method: "upi" })] });
    expect(rematch.result).toBe("done");
    const newDetail = await call(ALICE, "entry_detail", { p_turn_id: rematch.turnId });
    expect(newDetail.matched).toMatchObject({ rowId: row500.id, reference: "500000000001" });
    expect(newDetail.undoneMatches).toEqual([]);
    const oldDetailAfterRematch = await call(ALICE, "entry_detail", { p_turn_id: payTurnId });
    expect(oldDetailAfterRematch.matched).toBeNull();
    expect(oldDetailAfterRematch.undoneMatches).toHaveLength(1);
    expect(oldDetailAfterRematch.undoneMatches[0].rowId).toBe(row500.id);

    // Bindu cannot see Alice's reversed entry or undone match
    expect(await call(BINDU, "entry_detail", { p_turn_id: payTurnId })).toBeNull();
  });
});
