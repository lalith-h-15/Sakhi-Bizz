import "server-only";
import { createHash, createPrivateKey, createPublicKey, sign, verify, type KeyObject } from "node:crypto";
import { indiaToday } from "./dates";
import { moneyLeft } from "./report-rows";
import type { Passport, Profile } from "./book";
import type { Analytics } from "./records";
import { canonical, documentSchema, FORMAT, NOTICE, passportNumber, payloadSchema, SECTIONS, type PassportPayload, type Purpose, type Section, type Verdict } from "./passport-doc";

// Ed25519 with Node's own crypto. The private key is only in the setting PASSPORT_SIGNING_KEY on the server.
// It is optional: without it the app works, and only signed passports are switched off.

const derToText = (key: KeyObject) => key.export({ type: "spki", format: "der" }).toString("base64");
const nameOf = (key: KeyObject) => createHash("sha256").update(key.export({ type: "spki", format: "der" })).digest("hex").slice(0, 16);

type Keys = { sign: KeyObject | null; check: Map<string, KeyObject> };
let kept: { from: string; keys: Keys } | null = null;
/** Older public keys stay in PASSPORT_OLD_PUBLIC_KEYS, so passports signed before a change of key can still be checked. */
function keys(): Keys {
  const own = process.env.PASSPORT_SIGNING_KEY?.trim() ?? "";
  const older = process.env.PASSPORT_OLD_PUBLIC_KEYS?.trim() ?? "";
  const from = `${own}|${older}`;
  if (kept?.from === from) return kept.keys;
  const check = new Map<string, KeyObject>();
  let signing: KeyObject | null = null;
  try {
    if (own) {
      signing = createPrivateKey({ key: Buffer.from(own, "base64"), format: "der", type: "pkcs8" });
      if (signing.asymmetricKeyType !== "ed25519") signing = null;
    }
    if (signing) check.set(nameOf(createPublicKey(signing)), createPublicKey(signing));
    for (const one of older.split(",").map((part) => part.trim()).filter(Boolean)) {
      const key = createPublicKey({ key: Buffer.from(one, "base64"), format: "der", type: "spki" });
      if (key.asymmetricKeyType === "ed25519") check.set(nameOf(key), key);
    }
  } catch {
    // Never the key or the message, which could quote it.
    console.error("PASSPORT_SIGNING_KEY or PASSPORT_OLD_PUBLIC_KEYS is not usable");
  }
  kept = { from, keys: { sign: signing, check } };
  return kept.keys;
}

export const canSign = () => keys().sign !== null;
/** For anyone who wants to check a signature without this app. Public keys are meant to be public. */
export const publicKeys = () => [...keys().check].map(([keyId, key]) => ({ keyId, algorithm: "Ed25519" as const, publicKey: derToText(key) }));

type Source = { id: string; passport: Passport; analytics: Analytics; profile: Profile; purpose: Purpose; sections: Section[]; expiresOn: string; now?: Date };

/** Only what she ticked goes in. What she left out is named, but without its figures. */
export function makePayload({ id, passport, analytics, profile, purpose, sections, expiresOn, now = new Date() }: Source): PassportPayload {
  const { report } = passport;
  const has = (section: Section) => sections.includes(section);
  const paid = (...methods: (string | null)[]) => analytics.methods.filter(({ method }) => methods.includes(method)).reduce((sum, { paise }) => sum + paise, 0);
  const own = keys().sign;
  if (!own) throw new Error("No signing key");
  return payloadSchema.parse({
    format: FORMAT, id, number: passportNumber(id),
    issuer: { name: "SakhiBiz Passport (prototype)", keyId: nameOf(createPublicKey(own)) },
    issuedAt: now.toISOString(), expiresOn, period: { from: report.from, to: report.to }, purpose,
    disclosed: SECTIONS.filter(has), notDisclosed: SECTIONS.filter((section) => !has(section)),
    synthetic: profile.practice,
    claims: {
      ...(has("identity") && { identity: { businessName: profile.businessName, ownerName: profile.ownerName, businessType: profile.businessType, homeBased: profile.homeBased } }),
      ...(has("activity") && { activity: { firstOn: passport.firstOn, activeMonths: passport.activeMonths, activeDays: passport.activeDays, customers: passport.customerCount, returningCustomers: passport.returningCount } }),
      ...(has("sales") && { sales: { salesPaise: analytics.salesPaise, orders: analytics.orderCount, averageOrderPaise: analytics.averagePaise } }),
      ...(has("received") && { received: { receivedPaise: report.receivedPaise, payments: report.paymentCount, cashPaise: paid("cash"), digitalPaise: paid("upi", "bank"), notSaidPaise: paid(null, "other") } }),
      ...(has("spending") && { spending: { expensePaise: report.expensePaise, refundPaise: report.refundPaise, otherIncomePaise: report.incomePaise,
        // What is left, together with what went out, would tell what came in.
        ...(has("received") && { operatingSurplusPaise: moneyLeft(report) }) } }),
      ...(has("outstanding") && { outstanding: { duePaise: report.duePaise } }),
      ...(has("products") && { products: analytics.items.slice(0, 10).map(({ name, orders, paise }) => ({ name, orders, salesPaise: paise })) }),
    },
    provenance: {
      entries: passport.evidence,
      ...(has("received") && { receivedPaise: passport.receivedSupport }),
      reviews: passport.reviews,
      undecided: passport.undecided,
    },
    notice: NOTICE,
  });
}

export function signPayload(payload: PassportPayload): { text: string; signature: string; keyId: string } {
  const own = keys().sign;
  if (!own) throw new Error("No signing key");
  const text = canonical(payload);
  return { text, signature: sign(null, Buffer.from(text, "utf8"), own).toString("base64url"), keyId: payload.issuer.keyId };
}

/** Looks only at the signature. Whether she ended the passport is known by the database. */
export function checkSignature(text: string, signature: string, keyId: string): "valid" | "changed" | "unknown_key" {
  const key = keys().check.get(keyId);
  if (!key) return "unknown_key";
  try {
    return verify(null, Buffer.from(text, "utf8"), key, Buffer.from(signature, "base64url")) ? "valid" : "changed";
  } catch {
    return "changed";
  }
}
export function readPayload(text: string | null): PassportPayload | null {
  if (!text) return null;
  try {
    return payloadSchema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
}

type Stored = { state: "active" | "revoked" | "expired" | "superseded"; payload: string | null; signature: string; keyId: string } | null;
/** The passport behind a scanned code. Its figures are only shown when signature and content fit together. */
export function judgeStored(id: string, stored: Stored): { verdict: Verdict; payload: PassportPayload | null } {
  if (!stored) return { verdict: "unknown", payload: null };
  if (stored.state === "revoked" || stored.state === "expired") return { verdict: stored.state, payload: null };
  const signature = checkSignature(stored.payload ?? "", stored.signature, stored.keyId);
  const payload = readPayload(stored.payload);
  if (signature === "unknown_key") return { verdict: "unknown_key", payload: null };
  if (signature !== "valid" || !payload || payload.id !== id || payload.issuer.keyId !== stored.keyId) return { verdict: "changed", payload: null };
  if (payload.expiresOn < indiaToday()) return { verdict: "expired", payload: null };
  return { verdict: stored.state === "superseded" ? "superseded" : "valid", payload };
}

/** A JSON file someone was given. First its signature, then whether that passport is still in use. */
export async function judgeDocument(document: unknown, look: (id: string) => Promise<Stored>): Promise<{ verdict: Verdict; payload: PassportPayload | null }> {
  const parsed = documentSchema.safeParse(document).data;
  if (!parsed) return { verdict: "unreadable", payload: null };
  let text: string;
  try {
    text = canonical(parsed.payload);
  } catch {
    return { verdict: "changed", payload: null };
  }
  const signature = checkSignature(text, parsed.signature, parsed.keyId);
  if (signature !== "valid") return { verdict: signature, payload: null };
  const payload = payloadSchema.safeParse(parsed.payload).data;
  if (!payload || payload.issuer.keyId !== parsed.keyId) return { verdict: "changed", payload: null };
  const stored = await look(payload.id);
  if (!stored) return { verdict: "unknown", payload: null };
  if (stored.state === "revoked" || stored.state === "expired") return { verdict: stored.state, payload: null };
  if (stored.payload !== text) return { verdict: "changed", payload: null };
  return { verdict: stored.state === "superseded" ? "superseded" : "valid", payload };
}
export const passportFile = (text: string, signature: string, keyId: string) => JSON.stringify({ payload: JSON.parse(text), signature, algorithm: "Ed25519", keyId }, null, 2);
