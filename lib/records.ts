import "server-only";
import { z } from "zod";
import { BUSINESS_TYPES, ENTRY_WAYS, UNITS } from "./catalogue";
import { call, entrySchema } from "./ledger";
import { EVENT_KINDS, METHODS } from "./events";
import { LANGUAGES, type Language } from "./languages";
import type { MatchContext } from "./matching";
import type { StatementRow } from "./statement";
import { EVIDENCE_LEVELS } from "./turn-types";

// Price list, statements, sharing with a reviewer and passports. As in ledger.ts, every function runs in the
// database as the signed-in user, and the database takes the user from the session.

const paise = z.number().int().nonnegative();
const count = z.number().int().nonnegative();
const note = z.string().nullable();
const day = z.iso.date();
const done = <T extends [string, ...string[]]>(...results: T) => z.object({ result: z.enum(results) });

// ---------------------------------------------------------------- account

export const roleSchema = z.object({ reviewer: z.object({ name: z.string(), group: z.string(), code: z.string() }).nullable(), practice: z.boolean() });
export type Role = z.infer<typeof roleSchema>;
export const myRole = () => call(roleSchema, "my_role");

export const businessSchema = z.object({
  ownerName: z.string(), businessName: z.string(), language: z.enum(LANGUAGES),
  businessType: z.enum(BUSINESS_TYPES).nullable(), homeBased: z.boolean().nullable(), entryPreference: z.enum(ENTRY_WAYS), practice: z.boolean(),
  onboardingCompleted: z.boolean().optional(), place: z.string().optional(), contact: z.string().optional(),
});
export const saveBusiness = async (profile: z.infer<typeof businessSchema>) => void (await call(z.unknown(), "save_business", { p_profile: profile }));

// ---------------------------------------------------------------- price list

const itemSchema = z.object({
  id: z.uuid(), name: z.string(), otherNames: note, kind: z.enum(["product", "service"]), unit: z.enum(UNITS), category: note, active: z.boolean(), pricePaise: paise.nullable(),
  prices: z.array(z.object({ paise, from: day, addedAt: z.string() })),
});
export type CatalogueItem = z.infer<typeof itemSchema>;
export const catalogue = () => call(z.array(itemSchema), "catalogue");
export type ItemInput = { name: string; otherNames: string | null; kind: "product" | "service"; unit: (typeof UNITS)[number]; category: string | null; active: boolean; pricePaise: number | null; from: string };
export const saveItem = (id: string | null, item: ItemInput) =>
  call(z.object({ result: z.enum(["saved", "exists", "too_many", "bad_date", "not_found"]), id: z.uuid().optional() }), "save_catalogue_item", { p_id: id, p_item: item });

// ---------------------------------------------------------------- statements

export const ROW_STATES = ["open", "later", "unknown", "business", "personal", "household", "excluded"] as const;
export type RowState = (typeof ROW_STATES)[number];
const rowSchema = z.object({
  id: z.uuid(), on: day, direction: z.enum(["in", "out"]), amountPaise: paise, reference: note, counterparty: note, description: z.string(),
  state: z.enum(ROW_STATES), decidedAt: note, source: z.enum(["bank", "upi"]), fileName: z.string(), line: count,
  entry: z.object({ turnId: z.uuid(), kind: z.enum(EVENT_KINDS), customerName: note, item: note, how: z.enum(["link", "record"]) }).nullable(),
});
export type BankRow = z.infer<typeof rowSchema>;
const statementBookSchema = z.object({
  counts: z.object({ todo: count, business: count, private: count, all: count }),
  rows: z.array(rowSchema), more: z.boolean(),
  imports: z.array(z.object({ id: z.uuid(), source: z.enum(["bank", "upi"]), fileName: z.string(), at: z.string(), rows: count, new: count, duplicates: count, skipped: count, removedAt: note })),
});
export type StatementBook = z.infer<typeof statementBookSchema>;
export const VIEWS = ["todo", "business", "private", "all"] as const;
export type View = (typeof VIEWS)[number];
export const statementBook = (view: View, offset = 0) => call(statementBookSchema, "statement_book", { p_view: view, p_offset: offset });
export const knownRows = (fingerprints: string[]) => (fingerprints.length ? call(z.array(z.string()), "known_rows", { p_fingerprints: fingerprints }) : Promise.resolve([]));
export const importStatement = (file: { source: "bank" | "upi"; name: string; hash: string; mapping: object }, rows: Omit<StatementRow, "twin">[], skipped: object[], agreed: boolean) =>
  call(z.discriminatedUnion("result", [z.object({ result: z.literal("imported"), id: z.uuid(), new: count, duplicates: count }), done("no_consent", "bad_input")]), "import_statement",
    { p_file: file, p_rows: rows, p_skipped: skipped, p_agreed: agreed });
export const removeImport = (id: string) => call(z.object({ result: z.enum(["removed", "not_found"]), rows: count.optional(), kept: count.optional() }), "remove_import", { p_import_id: id });

const listed = z.object({ id: z.uuid(), name: z.string(), otherNames: note, unit: z.enum(UNITS), pricePaise: paise.nullable() });
const contextSchema = z.object({
  row: rowSchema,
  entries: z.array(z.object({ turnId: z.uuid(), kind: z.enum(["payment", "income", "expense", "refund"]), on: day, amountPaise: paise, customerId: z.uuid().nullable(), item: note, method: z.enum(METHODS).nullable() })),
  orders: z.array(z.object({ id: z.uuid(), customerId: z.uuid(), item: z.string(), totalPaise: paise, paidPaise: paise, balancePaise: paise, on: day })),
  customers: z.array(z.object({ id: z.uuid(), name: z.string(), note, aliases: z.array(z.string()), advancePaise: paise })),
  catalogue: z.array(listed.extend({ pricedLater: z.boolean() })), rejected: z.array(z.string()),
  history: z.array(z.object({ at: z.string(), action: z.string(), state: note })),
});
export type RowContext = z.infer<typeof contextSchema> & MatchContext;
export const matchContext = (rowId: string): Promise<RowContext | null> => call(contextSchema.nullable(), "match_context", { p_row_id: rowId });
const decidedSchema = z.object({ result: z.enum(["done", "already", "not_found", "bad_match", "entry_taken", "take_back_first", "refused"]), turnId: z.uuid().optional(), why: z.string().optional() });
export type RowDecision = z.infer<typeof decidedSchema>;
export const decideRow = (rowId: string, choice: object) => call(decidedSchema, "decide_row", { p_row_id: rowId, p_choice: choice });
export const recordExpense = (id: string, language: Language, post: object, fileType: string, base64: string) =>
  call(z.object({ result: z.enum(["saved", "refused"]), turnId: z.uuid().optional(), why: z.string().optional() }), "record_expense", { p_item_id: id, p_language: language, p_post: post, p_file_type: fileType, p_file_base64: base64 });

// ---------------------------------------------------------------- analysis

const part = { orders: count, paise };
const analyticsSchema = z.object({
  from: day, to: day, salesPaise: paise, orderCount: count, averagePaise: paise.nullable(),
  items: z.array(z.object({ id: z.uuid().nullable(), name: z.string(), kind: z.enum(["product", "service"]).nullable(), unit: z.enum(UNITS).nullable(), category: note, quantityMilli: count, ...part })),
  categories: z.array(z.object({ name: note, ...part })),
  methods: z.array(z.object({ method: z.enum(METHODS).nullable(), count, paise })),
  step: z.enum(["day", "week", "month"]),
  trend: z.array(z.object({ from: day, to: day, salesPaise: paise, receivedPaise: paise, expensePaise: paise })),
  bank: z.object({ undecidedIn: count, undecidedInPaise: paise, undecidedOut: count, undecidedOutPaise: paise, matched: count, personal: count, household: count, excluded: count }),
});
export type Analytics = z.infer<typeof analyticsSchema>;
export const analytics = (from: string, to: string) => call(analyticsSchema, "business_analytics", { p_from: from, p_to: to });

// ---------------------------------------------------------------- sharing and reviewing

export const OUTCOMES = ["attested", "clarify", "disputed", "personal"] as const;
export type Outcome = (typeof OUTCOMES)[number];
const reviewLine = z.object({ outcome: z.enum([...OUTCOMES, "answered"]), by: z.string(), note, at: z.string() });
export type ReviewLine = z.infer<typeof reviewLine>;
export const findReviewer = (code: string) => call(z.object({ name: z.string(), group: z.string() }).nullable(), "find_reviewer", { p_code: code });
export const createShare = (share: { code: string; purpose: string; turnIds: string[]; documents: boolean; names: boolean; days: number }) =>
  call(z.object({ result: z.enum(["shared", "no_reviewer", "bad_input", "not_found"]), id: z.uuid().optional() }), "create_share",
    { p_code: share.code, p_purpose: share.purpose, p_turn_ids: share.turnIds, p_documents: share.documents, p_names: share.names, p_days: share.days });
export const revokeShare = (id: string) => call(done("ended", "not_found"), "revoke_share", { p_share_id: id });
export const answerReview = (shareId: string, turnId: string, text: string) => call(done("answered", "needs_note", "not_found"), "answer_review", { p_share_id: shareId, p_turn_id: turnId, p_note: text });
const shareSchema = z.object({
  id: z.uuid(), reviewer: z.string(), group: z.string(), purpose: z.string(), at: z.string(), withDocuments: z.boolean(), withNames: z.boolean(), expiresOn: day, revokedAt: note, active: z.boolean(),
  items: z.array(z.object({ entry: entrySchema, opened: z.boolean(), reviews: z.array(reviewLine) })),
});
export type Share = z.infer<typeof shareSchema>;
export const myShares = () => call(z.array(shareSchema), "my_shares");

const queueSchema = z.array(z.object({ id: z.uuid(), owner: note, business: note, practice: z.boolean(), purpose: z.string(), at: z.string(), expiresOn: day, entries: count, waiting: count }));
export type Queue = z.infer<typeof queueSchema>;
export const reviewQueue = () => call(queueSchema, "review_queue");
const sharedEntry = z.object({
  turnId: z.uuid(), kind: z.enum(EVENT_KINDS), on: day, amountPaise: paise, item: note, category: note, method: z.enum(METHODS).nullable(), withdrawn: z.boolean(), customerName: note,
  evidence: z.array(z.enum(EVIDENCE_LEVELS)), documents: z.array(z.object({ id: z.uuid(), type: z.string(), at: z.string() })), opened: z.boolean(), reviews: z.array(reviewLine),
});
export type SharedEntry = z.infer<typeof sharedEntry>;
const reviewShareSchema = z.object({
  id: z.uuid(), owner: note, business: note, purpose: z.string(), withDocuments: z.boolean(), withNames: z.boolean(), practice: z.boolean(), expiresOn: day, entries: z.array(sharedEntry),
});
export type ReviewShare = z.infer<typeof reviewShareSchema>;
export const reviewShare = (id: string) => call(reviewShareSchema.nullable(), "review_share", { p_share_id: id });
export const reviewEntry = (shareId: string, turnId: string) => call(sharedEntry.nullable(), "review_entry", { p_share_id: shareId, p_turn_id: turnId });
export const reviewDocument = (shareId: string, id: string) => call(z.object({ type: z.string(), base64: z.string() }).nullable(), "review_document", { p_share_id: shareId, p_evidence_id: id });
export const submitReview = (shareId: string, turnId: string, outcome: Outcome, text: string | null) =>
  call(done("reviewed", "open_first", "needs_note", "withdrawn", "not_found"), "submit_review", { p_share_id: shareId, p_turn_id: turnId, p_outcome: outcome, p_note: text });

const auditSchema = z.array(z.object({ id: z.number().int(), at: z.string(), action: z.string(), mine: z.boolean(), detail: z.record(z.string(), z.unknown()) }));
export type Audit = z.infer<typeof auditSchema>;
export const auditTrail = (before: number | null) => call(auditSchema, "audit_trail", { p_before: before });

// ---------------------------------------------------------------- passports

const storedSchema = z.object({
  id: z.uuid(), payload: z.string(), signature: z.string(), keyId: z.string(), purpose: z.string(), from: day, to: day, issuedAt: z.string(), expiresOn: day, revokedAt: note, superseded: z.boolean(),
});
export type StoredPassport = z.infer<typeof storedSchema>;
export const myPassports = () => call(z.array(storedSchema), "my_passports");
export const storePassport = (one: { id: string; payload: string; signature: string; keyId: string; purpose: string; from: string; to: string; expiresOn: string }) =>
  call(done("stored", "flagged", "bad_input"), "store_passport",
    { p_id: one.id, p_payload: one.payload, p_signature: one.signature, p_key_id: one.keyId, p_purpose: one.purpose, p_from: one.from, p_to: one.to, p_expires: one.expiresOn });
export const revokePassport = (id: string) => call(done("ended", "not_found"), "revoke_passport", { p_id: id });
const checkSchema = z.object({
  state: z.enum(["active", "revoked", "expired", "superseded"]), issuedAt: z.string(), expiresOn: day, revokedAt: note, payload: note, signature: z.string(), keyId: z.string(),
}).nullable();
export const passportCheck = (id: string) => call(checkSchema, "passport_check", { p_id: id });
