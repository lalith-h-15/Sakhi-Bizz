import "server-only";
import { z } from "zod";
import type { Book, StoredItem } from "./batch";
import type { Language } from "./languages";
import { LANGUAGES } from "./languages";
import { call, entrySchema } from "./ledger";
import { BUSINESS_TYPES, ENTRY_WAYS, UNITS } from "./catalogue";
import { isVisitor } from "./public-demo";
import { catalogue } from "./records";
import { CATEGORIES } from "./events";

// The whole business book. Like in ledger.ts, every function runs in the database as the signed-in user.

const paise = z.number().int().nonnegative();
const count = z.number().int().nonnegative();
const note = z.string().nullable();
const day = z.iso.date();

// ---------------------------------------------------------------- review lists

const contextSchema = z.object({
  today: day,
  batch: z.object({ id: z.uuid(), version: z.number().int(), items: z.array(z.custom<StoredItem>((value) => typeof (value as StoredItem | null)?.event === "object")) }).nullable(),
  customers: z.array(z.object({ id: z.uuid(), name: z.string(), note, aliases: z.array(z.string()), advancePaise: paise })),
  orders: z.array(z.object({ id: z.uuid(), customerId: z.uuid(), item: z.string(), totalPaise: paise, paidPaise: paise, balancePaise: paise, status: z.enum(["open", "done", "cancelled"]) })),
  recent: z.array(z.object({ kind: z.string(), customerId: z.uuid().nullable(), amountPaise: paise.nullable(), on: day, item: note, category: note, at: z.string() })),
});
export type BatchContext = Book & { batch: { id: string; version: number; items: StoredItem[] } | null };
export async function batchContext(): Promise<BatchContext> {
  const [context, items] = await Promise.all([call(contextSchema, "batch_context"), catalogue()]);
  return { ...context, catalogue: items.filter(({ active }) => active) };
}

const savedBatchSchema = z.discriminatedUnion("result", [
  z.object({ result: z.literal("saved"), id: z.uuid(), version: z.number().int() }),
  z.object({ result: z.enum(["closed", "stale"]) }),
]);
export const saveBatch = (batch: { id: string; version: number } | null, language: Language, items: StoredItem[]) =>
  call(savedBatchSchema, "save_batch", { p_batch_id: batch?.id ?? null, p_version: batch?.version ?? null, p_language: language, p_items: items });

const confirmedSchema = z.discriminatedUnion("result", [
  z.object({ result: z.enum(["saved", "already_saved"]), entries: z.array(entrySchema.extend({ itemId: z.uuid() })) }),
  z.object({ result: z.literal("refused"), why: z.string(), itemId: z.string() }),
  z.object({ result: z.enum(["stale", "not_found"]) }),
]);
export const confirmBatch = (id: string, version: number, itemIds: string[]) =>
  call(confirmedSchema, "confirm_batch", { p_batch_id: id, p_version: version, p_item_ids: itemIds });

// ---------------------------------------------------------------- history and reports

export type HistoryFilter = {
  from?: string; to?: string; customerId?: string; kinds?: string[]; status?: "confirmed" | "reversed"; search?: string;
  before?: { on: string; seq: number }; limit?: number;
};
const historySchema = z.object({ entries: z.array(entrySchema), more: z.boolean() });
export const entryHistory = (filter: HistoryFilter = {}) =>
  call(historySchema, "entry_history", {
    p_from: filter.from ?? null, p_to: filter.to ?? null, p_customer_id: filter.customerId ?? null, p_kinds: filter.kinds ?? null,
    p_status: filter.status ?? null, p_search: filter.search ?? null, p_before_on: filter.before?.on ?? null, p_before_seq: filter.before?.seq ?? null, p_limit: filter.limit ?? 30,
  });

const detailSchema = entrySchema.extend({
  said: z.string(),
  inputKind: z.enum(["voice", "typed", "tap", "statement", "photo"]),
  quantityMilli: count.nullable(),
  listed: z.object({ name: z.string(), unit: z.enum(UNITS), pricePaise: paise.nullable() }).nullable(),
  matched: z.object({ rowId: z.uuid(), on: day, reference: note, counterparty: note, fileName: z.string() }).nullable(),
  undoneMatches: z.array(z.object({ rowId: z.uuid(), on: day, reference: note, counterparty: note, fileName: z.string(), amountPaise: paise, voidedAt: z.string() })).default([]),
  reviews: z.array(z.object({ outcome: z.enum(["attested", "clarify", "disputed", "personal", "answered"]), by: z.string(), note, at: z.string() })),
  events: z.array(z.object({ at: z.string(), event: z.string(), amountPaise: paise, reason: note })),
  proofs: z.array(z.object({ id: z.uuid(), level: z.enum(["document_supported", "reconciled", "shg_attested"]), at: z.string(), hasFile: z.boolean() })),
});
export type EntryDetail = z.infer<typeof detailSchema>;
export const entryDetail = (turnId: string) => call(detailSchema.nullable(), "entry_detail", { p_turn_id: turnId });

export const reportSchema = z.object({
  from: day, to: day,
  receivedPaise: paise, paymentCount: count, fullCount: count, partialCount: count, advanceCount: count,
  refundPaise: paise, refundCount: count, incomePaise: paise, incomeCount: count, expensePaise: paise, expenseCount: count,
  expenses: z.array(z.object({ category: z.enum(CATEGORIES), paise, count })),
  orderCount: count, orderValuePaise: paise, doneCount: count, cancelledCount: count, reversedCount: count, reversedPaise: paise,
  /** What customers owe at the end of the last day. */
  duePaise: paise,
  entryCount: count,
  customers: z.array(z.object({ id: z.uuid(), name: z.string(), note, orderedPaise: paise, receivedPaise: paise, refundPaise: paise, duePaise: paise })),
  days: z.array(z.object({ day, receivedPaise: paise, expensePaise: paise, refundPaise: paise, incomePaise: paise, orderValuePaise: paise })),
});
export type Report = z.infer<typeof reportSchema>;
export const businessReport = (from: string, to: string) => call(reportSchema, "business_report", { p_from: from, p_to: to });

const passportSchema = z.object({
  report: reportSchema, firstOn: day.nullable(), activeDays: count, activeMonths: count, customerCount: count, returningCount: count,
  evidence: z.object({ self_reported: count, document_supported: count, reconciled: count, shg_attested: count }),
  receivedSupport: z.object({ self_reported: paise, document_supported: paise, reconciled: paise, shg_attested: paise }),
  reviews: z.object({ attested: count, clarify: count, disputed: count, personal: count }),
  undecided: z.object({ count, amountPaise: paise }).default({ count: 0, amountPaise: 0 }),
});
export type Passport = z.infer<typeof passportSchema>;
export const passport = (from: string, to: string) => call(passportSchema, "passport", { p_from: from, p_to: to });

// ---------------------------------------------------------------- customers, profile, receipts, evidence

const customerListSchema = z.object({
  count,
  customers: z.array(z.object({ id: z.uuid(), name: z.string(), note, duePaise: paise, openOrders: count, advancePaise: paise })),
});
export type CustomerList = z.infer<typeof customerListSchema>;
export const customerList = (search?: string, offset = 0) => call(customerListSchema, "customer_list", { p_search: search ?? null, p_offset: offset });

const customerSchema = z.object({
  id: z.uuid(), name: z.string(), note, aliases: z.array(z.string()), duePaise: paise, advancePaise: paise, orderedPaise: paise, receivedPaise: paise, refundPaise: paise,
  orders: z.array(z.object({ id: z.uuid(), item: z.string(), totalPaise: paise, paidPaise: paise, balancePaise: paise, status: z.enum(["open", "done", "cancelled"]), orderedOn: day, dueOn: day.nullable() })),
});
export type CustomerDetail = z.infer<typeof customerSchema>;
export const customerDetail = (id: string) => call(customerSchema.nullable(), "customer_detail", { p_customer_id: id });
export const updateCustomer = (id: string, name: string, about: string | null) =>
  call(z.object({ result: z.enum(["saved", "not_found", "bad_input"]) }), "update_customer", { p_customer_id: id, p_name: name, p_note: about });

const profileSchema = z.object({ ownerName: note, businessName: note, language: z.enum(LANGUAGES).nullable(), canClear: z.boolean(), hasEntries: z.boolean(),
  businessType: z.enum(BUSINESS_TYPES).nullable(), homeBased: z.boolean().nullable(), entryPreference: z.enum(ENTRY_WAYS), practice: z.boolean(),
  /** Missing when the database is older than this code. */
  onboardingCompleted: z.boolean().optional(),
  place: note.optional(), contact: note.optional(),
});
export type Profile = z.infer<typeof profileSchema>;
export const myProfile = async (): Promise<Profile> => {
  const profile = await call(profileSchema, "my_profile");
  // A visitor looks at a business that is already set up, and can neither load nor empty it.
  return (await isVisitor()) ? { ...profile, canClear: false, onboardingCompleted: true, contact: null } : profile;
};

/** A new entrepreneur sets up her business before she sees an empty dashboard. */
export const needsOnboarding = (profile: Profile | null) => !!profile && profile.onboardingCompleted === false && !profile.hasEntries;

const receiptSchema = z.discriminatedUnion("result", [
  z.object({ result: z.literal("issued"), number: z.string(), issuedAt: z.string(), entry: entrySchema, profile: profileSchema }),
  z.object({ result: z.enum(["not_found", "reversed"]) }),
]);
export type Receipt = Extract<z.infer<typeof receiptSchema>, { result: "issued" }>;
export const issueReceipt = (turnId: string) => call(receiptSchema, "issue_receipt", { p_turn_id: turnId });

export const addDocument = (turnId: string, type: string, base64: string) =>
  call(z.object({ result: z.enum(["added", "not_found", "too_many"]) }), "add_document", { p_turn_id: turnId, p_file_type: type, p_file_base64: base64 });
export const documentFile = (id: string) => call(z.object({ type: z.string(), base64: z.string() }).nullable(), "document_file", { p_evidence_id: id });
