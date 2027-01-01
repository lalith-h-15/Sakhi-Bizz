import { z } from "zod";

// What a signed passport says. No secret and no signing here, so the browser can show one too.

export const PURPOSES = ["group", "lender", "scheme", "supplier", "other"] as const;
export type Purpose = (typeof PURPOSES)[number];
export const SECTIONS = ["identity", "activity", "sales", "received", "spending", "outstanding", "products"] as const;
export type Section = (typeof SECTIONS)[number];
/** A sensible start for each purpose. She can change every tick. */
export const START_WITH: Record<Purpose, Section[]> = {
  group: ["identity", "activity", "sales", "received", "outstanding"],
  lender: ["identity", "activity", "sales", "received", "spending", "outstanding"],
  scheme: ["identity", "activity", "sales"],
  supplier: ["identity", "activity", "received"],
  other: ["identity"],
};
export const FORMAT = "sakhibiz-passport/1";
export const NOTICE = "Made from the owner's own confirmed records in a prototype app. The signature proves that this document was not changed after it was made. It does not prove that the records are true. It is not a bank statement, a credit score, a W3C Verifiable Credential or a promise of any loan.";

const paise = z.number().int();
const count = z.number().int().nonnegative();
const text = z.string().max(120).nullable();
const four = z.strictObject({ self_reported: count, document_supported: count, reconciled: count, shg_attested: count });
export const payloadSchema = z.strictObject({
  format: z.literal(FORMAT),
  id: z.uuid(),
  number: z.string().max(20),
  issuer: z.strictObject({ name: z.string().max(80), keyId: z.string().max(64) }),
  issuedAt: z.iso.datetime(),
  expiresOn: z.iso.date(),
  period: z.strictObject({ from: z.iso.date(), to: z.iso.date() }),
  purpose: z.enum(PURPOSES),
  disclosed: z.array(z.enum(SECTIONS)),
  notDisclosed: z.array(z.enum(SECTIONS)),
  synthetic: z.boolean(),
  claims: z.strictObject({
    identity: z.strictObject({ businessName: text, ownerName: text, businessType: text, homeBased: z.boolean().nullable() }).optional(),
    activity: z.strictObject({ firstOn: z.iso.date().nullable(), activeMonths: count, activeDays: count, customers: count, returningCustomers: count }).optional(),
    sales: z.strictObject({ salesPaise: paise, orders: count, averageOrderPaise: paise.nullable() }).optional(),
    received: z.strictObject({ receivedPaise: paise, payments: count, cashPaise: paise, digitalPaise: paise, notSaidPaise: paise }).optional(),
    spending: z.strictObject({ expensePaise: paise, refundPaise: paise, otherIncomePaise: paise, operatingSurplusPaise: paise.optional() }).optional(),
    outstanding: z.strictObject({ duePaise: paise }).optional(),
    products: z.array(z.strictObject({ name: z.string().max(80), orders: count, salesPaise: paise })).max(10).optional(),
  }),
  provenance: z.strictObject({
    entries: four,
    receivedPaise: four.optional(),
    reviews: z.strictObject({ attested: count, clarify: count, disputed: count, personal: count }),
    undecided: z.strictObject({ count, amountPaise: paise }).optional(),
  }),
  notice: z.string().max(600),
});
export type PassportPayload = z.infer<typeof payloadSchema>;
export const documentSchema = z.strictObject({ payload: z.record(z.string(), z.unknown()), signature: z.string().max(200), algorithm: z.literal("Ed25519"), keyId: z.string().max(64) });

/** One text for one meaning: keys in order, no spaces. Whole numbers and texts only, so nothing can be written in two ways. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value).filter(([, one]) => one !== undefined).toSorted(([a], [b]) => (a < b ? -1 : 1)).map(([key, one]) => `${JSON.stringify(key)}:${canonical(one)}`).join(",")}}`;
  }
  if (typeof value === "number" && !Number.isSafeInteger(value)) throw new Error("Only whole numbers can be signed");
  return JSON.stringify(value) ?? "null";
}
export const passportNumber = (id: string) => `SBP-${id.slice(0, 8).toUpperCase()}`;

export type Verdict = "valid" | "changed" | "unknown_key" | "unknown" | "revoked" | "expired" | "superseded" | "unreadable";
