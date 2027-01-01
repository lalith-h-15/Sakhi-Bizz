// The signature of a passport with real keys: what a changed, withdrawn or foreign one looks like to whoever checks it.
import { generateKeyPairSync, verify, createPublicKey } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import type { Passport, Profile } from "@/lib/book";
import type { Analytics } from "@/lib/records";
import { canonical, NOTICE, SECTIONS, type PassportPayload } from "@/lib/passport-doc";
import { canSign, checkSignature, judgeDocument, judgeStored, makePayload, passportFile, publicKeys, signPayload } from "@/lib/passport-sign";
import { signedPassportPdf } from "@/lib/files/passport";

const newKey = () => generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");
const publicOf = (secret: string) => createPublicKey({ key: Buffer.from(publicKeys().find(() => true)?.publicKey ?? secret, "base64"), format: "der", type: "spki" }).export({ type: "spki", format: "der" }).toString("base64");
const ID = "33333333-3333-4333-8333-333333333333";
const four = (n: number) => ({ self_reported: n, document_supported: 1, reconciled: 1, shg_attested: 0 });
const passport: Passport = {
  report: {
    from: "2026-12-01", to: "2026-12-28", receivedPaise: 180_050, paymentCount: 3, fullCount: 1, partialCount: 1, advanceCount: 1, refundPaise: 10_000, refundCount: 1, incomePaise: 0, incomeCount: 0,
    expensePaise: 20_000, expenseCount: 1, expenses: [], orderCount: 2, orderValuePaise: 200_000, doneCount: 0, cancelledCount: 0, reversedCount: 0, reversedPaise: 0, duePaise: 50_000, entryCount: 7,
    customers: [{ id: "c", name: "Secret Lakshmi", note: "98765", orderedPaise: 1, receivedPaise: 1, refundPaise: 0, duePaise: 0 }], days: [],
  },
  firstOn: "2026-12-01", activeDays: 3, activeMonths: 1, customerCount: 1, returningCount: 0, evidence: four(5), receivedSupport: four(180_050), reviews: { attested: 0, clarify: 0, disputed: 0, personal: 0 }, undecided: { count: 3, amountPaise: 45_000 },
};
const analytics = {
  salesPaise: 200_000, orderCount: 2, averagePaise: 100_000, items: [{ name: "Blouse", orders: 2, paise: 200_000 }], methods: [{ method: "cash", count: 1, paise: 80_050 }, { method: "upi", count: 1, paise: 90_000 }, { method: null, count: 1, paise: 10_000 }],
} as unknown as Analytics;
const profile: Profile = { ownerName: "Saroja", businessName: "Saroja Tailors", language: "kn", canClear: false, hasEntries: true, businessType: "tailoring", homeBased: true, entryPreference: "voice", practice: true, onboardingCompleted: true };
const make = (sections: PassportPayload["disclosed"] = [...SECTIONS]) => makePayload({ id: ID, passport, analytics, profile, purpose: "group", sections, expiresOn: "2999-01-01", now: new Date("2026-12-29T06:00:00Z") });
const stored = (payload: PassportPayload, state: "active" | "revoked" | "expired" | "superseded" = "active") => {
  const { text, signature, keyId } = signPayload(payload);
  return { state, payload: text, signature, keyId };
};

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("PASSPORT_SIGNING_KEY", newKey());
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("signs so that anyone can check it with the public key alone", () => {
  const { text, signature, keyId } = signPayload(make());
  const [key] = publicKeys();
  expect(key!.keyId).toBe(keyId);
  expect(verify(null, Buffer.from(text), createPublicKey({ key: Buffer.from(key!.publicKey, "base64"), format: "der", type: "spki" }), Buffer.from(signature, "base64url"))).toBe(true);
  expect(JSON.stringify(publicKeys())).not.toContain(process.env.PASSPORT_SIGNING_KEY);
});

it("SEC-8 any changed figure, name, date or signature is found", async () => {
  const one = stored(make());
  const look = async () => one;
  const file = () => JSON.parse(passportFile(one.payload, one.signature, one.keyId)) as { payload: Record<string, never>; signature: string; keyId: string };
  expect(await judgeDocument(file(), look)).toMatchObject({ verdict: "valid", payload: { number: "SBP-33333333" } });
  const changes: ((document: ReturnType<typeof file>) => void)[] = [
    (d) => ((d.payload as unknown as PassportPayload).claims.received!.receivedPaise = 990_050), (d) => ((d.payload as unknown as PassportPayload).claims.identity!.businessName = "Someone else"),
    (d) => ((d.payload as unknown as PassportPayload).expiresOn = "2999-12-31"), (d) => ((d.payload as unknown as PassportPayload).synthetic = false),
    (d) => ((d.payload as unknown as PassportPayload).provenance.entries.shg_attested = 9),
    (d) => ((d.payload as unknown as PassportPayload).provenance.undecided!.amountPaise = 99_999),
    (d) => delete (d.payload as unknown as Partial<PassportPayload>).notice,
    (d) => (d.signature = `${d.signature[0] === "A" ? "B" : "A"}${d.signature.slice(1)}`), (d) => (d.signature = ""),
  ];
  for (const change of changes) {
    const document = file();
    change(document);
    expect(await judgeDocument(document, look)).toEqual({ verdict: "changed", payload: null });
  }
});

it("the order of the lines does not matter, only what they say", async () => {
  const one = stored(make());
  const reversed = Object.fromEntries(Object.entries(JSON.parse(one.payload) as object).toReversed());
  expect(await judgeDocument({ payload: reversed, signature: one.signature, algorithm: "Ed25519", keyId: one.keyId }, async () => one)).toMatchObject({ verdict: "valid" });
});

it("SEC-8 a passport signed with someone else's key is not from this app", async () => {
  const payload = make();
  const theirs = signPayload(payload);
  vi.stubEnv("PASSPORT_SIGNING_KEY", newKey());
  expect(await judgeDocument(JSON.parse(passportFile(theirs.text, theirs.signature, theirs.keyId)), async () => null)).toEqual({ verdict: "unknown_key", payload: null });
  expect(judgeStored(ID, { state: "active", payload: theirs.text, signature: theirs.signature, keyId: theirs.keyId }).verdict).toBe("unknown_key");
});

it("keeps older signed passports without undecided backward-compatible", async () => {
  const payload = make();
  const legacy = structuredClone(payload) as PassportPayload;
  delete legacy.provenance.undecided;
  const { text, signature, keyId } = signPayload(legacy);
  const oldStored = { state: "active" as const, payload: text, signature, keyId };
  const file = JSON.parse(passportFile(text, signature, keyId)) as unknown;
  const judged = await judgeDocument(file, async () => oldStored);
  expect(judged.verdict).toBe("valid");
  expect(judged.payload?.provenance.undecided).toBeUndefined();
});

it("a passport from before a change of key can still be checked", () => {
  const old = signPayload(make());
  const oldPublic = publicOf("");
  vi.stubEnv("PASSPORT_SIGNING_KEY", newKey());
  vi.stubEnv("PASSPORT_OLD_PUBLIC_KEYS", oldPublic);
  expect(checkSignature(old.text, old.signature, old.keyId)).toBe("valid");
});

it("SEC-9 a withdrawn, expired or replaced one says so, and the first two show no figures", async () => {
  const payload = make();
  const file = JSON.parse(passportFile(stored(payload).payload, stored(payload).signature, stored(payload).keyId)) as unknown;
  for (const state of ["revoked", "expired"] as const) {
    expect(judgeStored(ID, { ...stored(payload, state), payload: null })).toEqual({ verdict: state, payload: null });
    expect(await judgeDocument(file, async () => ({ ...stored(payload, state), payload: null }))).toEqual({ verdict: state, payload: null });
  }
  expect(judgeStored(ID, stored(payload, "superseded"))).toMatchObject({ verdict: "superseded", payload: { id: ID } });
  expect(await judgeDocument(file, async () => null)).toEqual({ verdict: "unknown", payload: null });
  expect(judgeStored(ID, null).verdict).toBe("unknown");
  expect(judgeStored("44444444-4444-4444-8444-444444444444", stored(payload)).verdict).toBe("changed");
});

it.each([[null], [{}], [[]], ["text"], [{ payload: {}, signature: "x", algorithm: "none", keyId: "x" }], [{ payload: {}, signature: "x", algorithm: "Ed25519", keyId: "x", extra: 1 }]])("SEC-10 cannot read %j as a passport", async (document) => {
  expect((await judgeDocument(document, async () => null)).verdict).toBe("unreadable");
});

it("SEC-6 holds only what she ticked, never a customer's name, and says what was left out", () => {
  const all = JSON.stringify(make());
  expect(all).not.toMatch(/Lakshmi|98765/);
  const little = make(["identity"]);
  expect(Object.keys(little.claims)).toEqual(["identity"]);
  expect(little.notDisclosed).toEqual(SECTIONS.filter((section) => section !== "identity"));
  expect(JSON.stringify(little)).not.toContain("200000");
  // How well the records are supported is always told, and always as separate numbers.
  expect(little.provenance.entries).toEqual(four(5));
  expect(little.synthetic).toBe(true);
  expect(NOTICE).toMatch(/not a bank statement, a credit score, a W3C Verifiable Credential/);
});

it("counts cash, digital and unknown apart, and they add up to what was received", () => {
  const { received, spending } = make().claims;
  expect(received).toEqual({ receivedPaise: 180_050, payments: 3, cashPaise: 80_050, digitalPaise: 90_000, notSaidPaise: 10_000 });
  expect(received!.cashPaise + received!.digitalPaise + received!.notSaidPaise).toBe(received!.receivedPaise);
  expect(spending!.operatingSurplusPaise).toBe(180_050 - 20_000 - 10_000);
});

it("never signs anything but whole numbers, and is off without a usable key", () => {
  expect(() => canonical({ a: 0.5 })).toThrow("whole numbers");
  expect(canonical({ b: [1, null], a: "x", c: undefined })).toBe('{"a":"x","b":[1,null]}');
  for (const key of ["", "not a key", generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "der" }).toString("base64")]) {
    vi.stubEnv("PASSPORT_SIGNING_KEY", key);
    expect(canSign()).toBe(false);
  }
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("not a key");
});

it.each(["en", "hi", "kn"] as const)("makes the PDF in %s with the signed file inside it", async (language) => {
  const payload = make();
  const { text, signature, keyId } = signPayload(payload);
  const pdf = await signedPassportPdf(payload, signature, passportFile(text, signature, keyId), `https://example.org/verify/${ID}`, language);
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  expect(pdf.toString("latin1")).toContain("/EmbeddedFile");
});

it("AUD-01 what was received is nowhere in the file when she leaves it out, and cannot be worked out", () => {
  const payload = make(SECTIONS.filter((section) => section !== "received"));
  expect(payload.provenance).not.toHaveProperty("receivedPaise");
  expect(payload.claims.spending).toEqual({ expensePaise: 20_000, refundPaise: 10_000, otherIncomePaise: 0 });
  expect(JSON.stringify(payload)).not.toMatch(/18005|15005/);
  expect(make().provenance).toHaveProperty("receivedPaise");
});
