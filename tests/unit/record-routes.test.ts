// The addresses for price list, statements, bills, sharing, reviews and passports: who may call them, what they refuse, and that an error says nothing.
import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const records = vi.hoisted(() => Object.fromEntries([
  "myRole", "saveBusiness", "catalogue", "saveItem", "statementBook", "knownRows", "importStatement", "removeImport", "matchContext", "decideRow", "recordExpense", "analytics", "findReviewer", "createShare",
  "revokeShare", "answerReview", "myShares", "reviewQueue", "reviewShare", "reviewEntry", "reviewDocument", "submitReview", "auditTrail", "myPassports", "storePassport", "revokePassport", "passportCheck",
].map((name) => [name, vi.fn()])) as Record<string, ReturnType<typeof vi.fn>>);
const book = vi.hoisted(() => ({ passport: vi.fn(), myProfile: vi.fn() }));
const { currentUserId, address } = vi.hoisted(() => ({ currentUserId: vi.fn<() => Promise<string | null>>(), address: { value: "1.1.1.1" } }));
vi.mock("@/lib/records", () => ({ ...records, OUTCOMES: ["attested", "clarify", "disputed", "personal"] }));
vi.mock("@/lib/book", () => book);
vi.mock("@/lib/supabase/server", () => ({ currentUserId }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "en" }) }), headers: async () => new Headers({ "x-forwarded-for": address.value }) }));

import { POST as bill } from "@/app/api/bill/route";
import { GET as passportFile } from "@/app/api/passports/[id]/file/route";
import { POST as passports } from "@/app/api/passports/route";
import { POST as products } from "@/app/api/products/route";
import { POST as profile } from "@/app/api/profile/route";
import { GET as reviewDocument } from "@/app/api/reviews/[shareId]/document/[id]/route";
import { POST as reviews } from "@/app/api/reviews/route";
import { POST as shares } from "@/app/api/shares/route";
import { DELETE as removeStatement } from "@/app/api/statements/[id]/route";
import { POST as decide } from "@/app/api/statements/rows/[id]/route";
import { POST as statements } from "@/app/api/statements/route";
import { GET as verifyKey } from "@/app/api/verify/key/route";
import { POST as verify } from "@/app/api/verify/route";
import { indiaToday } from "@/lib/dates";
import { MAX_DOCUMENT_BYTES } from "@/lib/document-type";

const ID = "33333333-3333-4333-8333-333333333333";
const params = (id = ID) => ({ params: Promise.resolve({ id }) });
const post = (body: unknown) => new Request("http://localhost/x", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
const ask = () => new Request("http://localhost/x");
const base64 = (text: string) => Buffer.from(text).toString("base64");
const today = indiaToday();
const CSV = "Date,Paid to,UTR,Amount,Type\n2026-12-01,Shaker,412345678901,90,CR\n2026-12-01,Lakshmi,412345678902,0,CR";
const file = { action: "preview", source: "upi", name: "my 9876543210.csv", file: base64(CSV), mapping: null, dateOrder: null, agreed: false };
const item = { id: null, name: "Blouse", otherNames: null, kind: "service", unit: "piece", category: null, active: true, pricePaise: 35_000, from: today };
const save = { action: "save", file: base64("%PDF-1.7 bill"), id: ID, language: "en", amountPaise: 20_000, on: today, item: "thread", category: "materials", method: null };
const share = { action: "create", code: "SAKHI-1", purpose: "loan", turnIds: [ID], documents: false, names: false, days: 30, agreed: true };
const make = { action: "make", purpose: "group", sections: ["identity"], from: "2026-12-01", to: "2026-12-20", days: 30, agreed: true };
const review = { shareId: ID, turnId: ID, outcome: "attested", note: null };

let user = 0;
beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("PASSPORT_SIGNING_KEY", generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "der" }).toString("base64"));
  currentUserId.mockResolvedValue(`user-${user++}`);
  address.value = `10.0.0.${user % 250}`;
  records.knownRows!.mockResolvedValue([]);
});
const untouched = () => {
  for (const [name, call] of Object.entries({ ...records, ...book })) if (name !== "knownRows") expect(call, name).not.toHaveBeenCalled();
};

it("SEC-1 asks everyone to sign in before anything is read", async () => {
  currentUserId.mockResolvedValue(null);
  const replies = await Promise.all([
    bill(post(save)), passports(post(make)), passportFile(ask(), params()), products(post(item)), profile(post({})), reviews(post(review)), shares(post(share)), statements(post(file)), decide(post({}), params()),
    removeStatement(ask(), params()), reviewDocument(ask(), { params: Promise.resolve({ shareId: ID, id: ID }) }),
  ]);
  expect(replies.map(({ status }) => status)).toEqual(replies.map(() => 401));
  untouched();
});

describe("statements", () => {
  it("a preview saves nothing and names the lines it cannot use", async () => {
    records.knownRows!.mockResolvedValue(["ref|412345678901|in|9000"]);
    const reply = await statements(post(file));
    expect(await reply.json()).toMatchObject({ state: "preview", needs: [], counts: { rows: 1, in: 1, out: 0, inPaise: 9_000, known: 1 }, rows: [{ counterparty: "Shaker", known: true }], skipped: [{ line: 3, why: "zero_amount" }] });
    expect(records.importStatement).not.toHaveBeenCalled();
  });

  it("imports only with her consent, and reads the figures again from the file", async () => {
    expect((await statements(post({ ...file, action: "import" }))).status).toBe(400);
    untouched();
    records.importStatement!.mockResolvedValue({ result: "imported", id: ID, new: 1, duplicates: 0 });
    expect(await (await statements(post({ ...file, action: "import", agreed: true }))).json()).toMatchObject({ state: "imported", new: 1, skipped: 1 });
    const [about, rows] = records.importStatement!.mock.calls[0]!;
    expect(about.name).not.toContain("9876543210");
    expect(rows).toEqual([expect.objectContaining({ amountPaise: 9_000, direction: "in", reference: "412345678901" })]);
    expect((await statements(post({ ...file, action: "import", agreed: true, rows: [{ amountPaise: 1 }] }))).status).toBe(400);
  });

  it("SEC-10 refuses files that are no statement, or too large", async () => {
    for (const [content, problem] of [["", "empty"], ["%PDF-1.7", "not_csv"], ["PK\u0003\u0004", "excel"]] as const) {
      const reply = await statements(post({ ...file, file: base64(content) }));
      expect([reply.status, (await reply.json()).problem]).toEqual([422, problem]);
    }
    expect((await statements(post({ ...file, file: "not base64!" }))).status).toBe(400);
    expect((await statements(post({ ...file, file: "A".repeat(1_500_000) }))).status).toBe(400);
    expect((await statements(post("{"))).status).toBe(400);
    untouched();
  });

  it("does not import while a column is unclear", async () => {
    const unclear = base64("Date,Details,Amount\n01/02/2026,x,5\n02/03/2026,y,6");
    expect((await statements(post({ ...file, action: "import", agreed: true, file: unclear }))).status).toBe(400);
    untouched();
  });
});

describe("one movement of money", () => {
  const set = { do: "set", language: "en", state: "personal" };
  it("passes on what she decided, and never lets the browser say that it is business", async () => {
    records.decideRow!.mockResolvedValue({ result: "done", state: "personal" });
    expect((await decide(post(set), params())).status).toBe(200);
    expect(records.decideRow).toHaveBeenCalledExactlyOnceWith(ID, { do: "set", state: "personal" });
    expect((await decide(post({ ...set, state: "business" }), params())).status).toBe(400);
    expect((await decide(post(set), params("1 or 1=1"))).status).toBe(400);
  });

  it("knows no amounts from the browser, and no line of someone else", async () => {
    const accept = { do: "accept", language: "en", key: "sale:x", rest: false, customerId: null, newName: null };
    expect((await decide(post({ ...accept, amountPaise: 1 }), params())).status).toBe(400);
    records.matchContext!.mockResolvedValue(null);
    expect((await decide(post(accept), params())).status).toBe(404);
    expect(records.decideRow).not.toHaveBeenCalled();
  });
});

describe("price list and profile", () => {
  it.each([
    ["no name", { ...item, name: " " }], ["a negative price", { ...item, pricePaise: -1 }], ["half a paisa", { ...item, pricePaise: 0.5 }], ["an unknown unit", { ...item, unit: "bucket" }],
    ["a day that does not exist", { ...item, from: "2026-02-30" }], ["someone else's id in the wrong form", { ...item, id: "1" }], ["another field", { ...item, userId: ID }],
  ])("refuses %s", async (_name, body) => {
    expect((await products(post(body))).status).toBe(400);
    untouched();
  });
  it("says when a name exists already", async () => {
    records.saveItem!.mockResolvedValue({ result: "exists" });
    expect((await products(post(item))).status).toBe(409);
  });
  it("keeps phone numbers out of the profile", async () => {
    const body = { ownerName: "Saroja 9876543210", businessName: "", language: "kn", businessType: "tailoring", homeBased: true, entryPreference: "assisted", practice: false };
    expect((await profile(post(body))).status).toBe(200);
    expect(JSON.stringify(records.saveBusiness!.mock.calls)).not.toContain("9876543210");
    expect((await profile(post({ ...body, entryPreference: "telepathy" }))).status).toBe(400);
  });
});

describe("a bill", () => {
  const says = (answer: object) => vi.fn<typeof fetch>(async () => Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(answer) }] } }] }));
  const answer = { is_bill: true, total_rupees: "1250.50", bill_date: "2026-12-01", seller: "Raj 9876543210", bought: "cloth", category: "materials" };
  beforeEach(() => vi.stubEnv("GEMINI_API_KEY", "secret-gemini"));

  it("is only read, never saved, and her private numbers are taken out", async () => {
    vi.stubGlobal("fetch", says(answer));
    const reply = await (await bill(post({ action: "read", file: save.file }))).json();
    expect(reply.bill).toMatchObject({ amountPaise: 125_050, on: "2026-12-01", category: "materials" });
    expect(reply.bill.item).not.toContain("9876543210");
    expect(records.recordExpense).not.toHaveBeenCalled();
  });
  it("invents nothing: unclear stays empty, a future day too, and no bill is no bill", async () => {
    vi.stubGlobal("fetch", says({ ...answer, total_rupees: null, bill_date: "2999-01-01" }));
    expect((await (await bill(post({ action: "read", file: save.file }))).json()).bill).toMatchObject({ amountPaise: null, on: null });
    vi.stubGlobal("fetch", says({ ...answer, is_bill: false }));
    expect(await (await bill(post({ action: "read", file: save.file }))).json()).toEqual({ bill: null });
  });
  it("SEC-12 says only that it does not work when the AI fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("quota for project secret-gemini", { status: 503 })));
    const reply = await bill(post({ action: "read", file: save.file }));
    expect([reply.status, await reply.json()]).toEqual([502, { error: "ai_unavailable" }]);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("secret-gemini");
  });
  it.each([
    ["a web page as photo", { ...save, file: base64("<html>") }], ["a file that is too large", { ...save, file: Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(MAX_DOCUMENT_BYTES)]).toString("base64") }],
    ["a day that has not come", { ...save, on: "2999-01-01" }], ["other without words", { ...save, category: "other", item: null }], ["no amount", { ...save, amountPaise: 0 }],
  ])("SEC-10 refuses %s", async (_name, body) => {
    expect((await bill(post(body))).status).toBe(400);
    untouched();
  });
});

describe("sharing and reviewing", () => {
  it("SEC-7 needs her agreement, entries and a purpose", async () => {
    for (const change of [{ agreed: false }, { turnIds: [] }, { purpose: " " }, { days: 365 }]) expect((await shares(post({ ...share, ...change }))).status).toBe(400);
    untouched();
  });
  it("finds a reviewer by code, and says no more when there is none", async () => {
    records.findReviewer!.mockResolvedValue(null);
    expect(await (await shares(post({ action: "find", code: "NOBODY" }))).json()).toEqual({ reviewer: null });
  });
  it("SEC-2 a reviewer gets nothing that was not given to them", async () => {
    records.submitReview!.mockResolvedValue({ result: "not_found" });
    expect((await reviews(post(review))).status).toBe(404);
    records.reviewDocument!.mockResolvedValue(null);
    expect((await reviewDocument(ask(), { params: Promise.resolve({ shareId: ID, id: ID }) })).status).toBe(404);
    expect((await reviews(post({ ...review, outcome: "approved" }))).status).toBe(400);
    expect((await reviews(post({ ...review, amountPaise: 1 }))).status).toBe(400);
  });
});

describe("passports", () => {
  const four = { self_reported: 1, document_supported: 0, reconciled: 0, shg_attested: 0 };
  const report = { from: make.from, to: make.to, receivedPaise: 9_000, paymentCount: 1, refundPaise: 0, incomePaise: 0, expensePaise: 0, duePaise: 0, entryCount: 1 };
  const summary = { report, firstOn: make.from, activeDays: 1, activeMonths: 1, customerCount: 1, returningCount: 0, evidence: four, receivedSupport: four, reviews: { attested: 0, clarify: 0, disputed: 0, personal: 0 } };
  beforeEach(() => {
    book.passport.mockResolvedValue(summary);
    book.myProfile.mockResolvedValue({ ownerName: "Saroja", businessName: null, businessType: null, homeBased: null, practice: true });
    records.analytics!.mockResolvedValue({ salesPaise: 0, orderCount: 0, averagePaise: null, items: [], methods: [] });
    records.storePassport!.mockResolvedValue({ result: "stored" });
  });

  it("is made on the server from the database, and can be checked by someone who is not signed in", async () => {
    expect((await passports(post(make))).status).toBe(200);
    const kept = records.storePassport!.mock.calls[0]![0];
    records.myPassports!.mockResolvedValue([{ ...kept, id: kept.id }]);
    const document = JSON.parse(await (await passportFile(new Request("http://localhost/x?as=json"), params(kept.id))).text());
    records.passportCheck!.mockResolvedValue({ state: "active", payload: kept.payload, signature: kept.signature, keyId: kept.keyId });
    currentUserId.mockResolvedValue(null);
    expect(await (await verify(post(document))).json()).toMatchObject({ verdict: "valid", payload: { synthetic: true, disclosed: ["identity"] } });
    document.payload.claims.identity.ownerName = "Someone else";
    expect(await (await verify(post(document))).json()).toEqual({ verdict: "changed", payload: null });
  });
  it("SEC-5 refuses figures from the browser, no agreement, and days that have not come", async () => {
    for (const change of [{ receivedPaise: 1 }, { agreed: false }, { sections: [] }, { to: "2999-01-01" }, { from: "2026-12-20", to: "2026-12-01" }]) expect((await passports(post({ ...make, ...change }))).status).toBe(400);
    untouched();
  });
  it("SEC-6 waits while an entry is flagged as personal, and needs records and a key", async () => {
    book.passport.mockResolvedValueOnce({ ...summary, reviews: { ...summary.reviews, personal: 1 } }).mockResolvedValueOnce({ ...summary, report: { ...report, entryCount: 0 } });
    expect(await (await passports(post(make))).json()).toEqual({ error: "flagged" });
    expect(await (await passports(post(make))).json()).toEqual({ error: "empty" });
    vi.stubEnv("PASSPORT_SIGNING_KEY", "");
    expect((await passports(post(make))).status).toBe(503);
    expect(records.storePassport).not.toHaveBeenCalled();
  });
  it("SEC-1 gives nobody the file of someone else", async () => {
    records.myPassports!.mockResolvedValue([]);
    expect((await passportFile(ask(), params())).status).toBe(404);
    expect((await passportFile(ask(), params("../x"))).status).toBe(404);
  });
  it("shows the public key and never the private one", async () => {
    const text = await (await verifyKey()).text();
    expect(text).toContain("publicKey");
    expect(text).not.toContain(process.env.PASSPORT_SIGNING_KEY);
  });
});

it("SEC-11 limits how often one person or one address can ask", async () => {
  currentUserId.mockResolvedValue("user-busy");
  records.findReviewer!.mockResolvedValue(null);
  const codes = [];
  for (let n = 0; n < 31; n++) codes.push((await shares(post({ action: "find", code: `TRY-${n}` }))).status);
  expect([codes.at(-2), codes.at(-1)]).toEqual([200, 429]);
  vi.stubEnv("VERCEL", "1");
  const checks = [];
  for (let n = 0; n < 301; n++) checks.push((await verify(post({}))).status);
  expect(checks.at(-1)).toBe(429);
});

it("SEC-12 an error never says what broke", async () => {
  records.findReviewer!.mockRejectedValue(new Error("Lakshmi 500"));
  const reply = await shares(post({ action: "find", code: "ANYONE" }));
  expect([reply.status, await reply.json()]).toEqual([500, { error: "setup" }]);
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("Lakshmi");
});
