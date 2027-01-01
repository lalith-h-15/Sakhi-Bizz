import "server-only";
import { z } from "zod";
import type { Language } from "./languages";
import type { Draft } from "./converse";
import { supabaseServer } from "./supabase/server";
import { isVisitor, sampleClient, VISITOR_READS } from "./public-demo";
import { CATEGORIES, EVENT_KINDS, METHODS } from "./events";
import { BLOCKED, EVIDENCE_LEVELS, REVERSAL_REASONS, type Choice, type ExpectedSnapshot, type Question, type ReversalReason } from "./turn-types";

// Every function here runs in the database as the signed-in user. The database itself
// takes the user from the session, so no user id is ever passed along or trusted.

const paise = z.number().int().nonnegative();
const note = z.string().nullable();

const bookSchema = z.array(
  z.object({
    id: z.uuid(),
    name: z.string(),
    note,
    aliases: z.array(z.string()),
    orders: z.array(z.object({ id: z.uuid(), item: z.string(), balancePaise: paise })),
    advancePaise: paise,
  }),
);
export type BookCustomer = z.infer<typeof bookSchema>[number];

const kind = z.enum(["payment", "use_advance"]);
const savedSchema = z.object({
  paymentId: z.uuid().nullable(),
  kind,
  customerName: z.string(),
  customerNote: note,
  item: z.string().nullable(),
  amountPaise: paise,
  orderPaise: paise,
  balancePaise: paise.nullable(),
  advancePaise: paise,
});

// After a card was made, other money can arrive for the same order. The card then
// shows a negative "after", and Confirm refuses it.
const cardSchema = z.object({
  turnId: z.uuid(),
  kind,
  customerName: z.string(),
  customerNote: note,
  item: z.string().nullable(),
  amountPaise: paise,
  orderPaise: paise,
  balanceBeforePaise: paise.nullable(),
  balanceAfterPaise: z.number().int().nullable(),
  advanceBeforePaise: paise,
  advanceAfterPaise: z.number().int(),
});

export const entrySchema = z.object({
  turnId: z.uuid(),
  kind: z.enum(EVENT_KINDS),
  savedAt: z.iso.datetime({ offset: true }),
  on: z.iso.date(),
  seq: z.number().int(),
  customerId: z.uuid().nullable(),
  customerName: note,
  customerNote: note,
  orderId: z.uuid().nullable(),
  item: note,
  amountPaise: paise,
  orderPaise: paise,
  beforePaise: paise.nullable(),
  method: z.enum(METHODS).nullable(),
  category: z.enum(CATEGORIES).nullable(),
  balanceBeforePaise: paise.nullable(),
  balanceAfterPaise: paise.nullable(),
  advanceBeforePaise: paise,
  advanceAfterPaise: z.number().int(),
  advanceInUse: z.boolean(),
  blocked: z.enum(BLOCKED).nullable(),
  evidence: z.array(z.enum(EVIDENCE_LEVELS)),
  receipt: note,
  reversed: z.object({ at: z.iso.datetime({ offset: true }), reason: z.enum(REVERSAL_REASONS) }).nullable(),
});
const reversalSchema = z.discriminatedUnion("result", [
  z.object({ result: z.enum(["reversed", "already_reversed", "stale", "advance_in_use", "blocked"]), entry: entrySchema }),
  z.object({ result: z.literal("not_found") }),
]);

const proposalSchema = z.discriminatedUnion("result", [
  z.object({ result: z.literal("proposed"), card: cardSchema }),
  z.object({ result: z.enum(["stale", "over_balance", "over_available", "not_found", "bad_amount"]) }),
]);
const askedSchema = z.discriminatedUnion("result", [
  z.object({ result: z.literal("asked"), id: z.uuid(), version: z.number().int() }),
  z.object({ result: z.literal("stale") }),
]);

// The question and the choices were written by this server. Only their shape is checked
// here, and every id in them is checked again by the database when it is used.
const openSchema = z
  .object({
    id: z.uuid(),
    version: z.number().int(),
    kind,
    customerId: z.uuid().nullable(),
    orderId: z.uuid().nullable(),
    item: z.string().nullable(),
    amountPaise: paise.nullable(),
    asAdvance: z.boolean(),
    question: z.custom<Question>((value) => typeof (value as Question | null)?.ask === "string").nullable(),
    options: z.array(z.custom<Option>((value) => typeof (value as Option | null)?.pick === "object")),
    card: cardSchema.nullable(),
  })
  .nullable();
export type OpenConversation = NonNullable<z.infer<typeof openSchema>>;

/** A choice as the database keeps it: what the button shows, and what picking it means. */
export type Option = {
  show: Choice;
  pick: { customerId: string } | { orderId: string } | { restAsAdvance: true } | { asAdvance: true } | { mostPossible: true };
};

const decisionSchema = z.discriminatedUnion("result", [
  z.object({ result: z.enum(["confirmed", "already_confirmed"]), payment: savedSchema }),
  z.object({ result: z.literal("over_balance"), balancePaise: paise }),
  z.object({ result: z.literal("over_available"), availablePaise: paise }),
  z.object({ result: z.enum(["cancelled", "not_pending", "not_found"]) }),
]);

const todaySchema = z.object({
  day: z.iso.date(),
  owedPaise: paise,
  receivedPaise: paise,
  orders: z.array(
    z.object({
      id: z.uuid(),
      customerId: z.uuid(),
      customerName: z.string(),
      customerNote: note,
      item: z.string(),
      totalPaise: paise,
      balancePaise: paise,
    }),
  ),
  dueSoon: z.array(z.object({ id: z.uuid(), customerId: z.uuid(), customerName: z.string(), item: z.string(), dueOn: z.iso.date() })),
  advances: z.array(z.object({ customerId: z.uuid(), customerName: z.string(), customerNote: note, leftPaise: paise })),
});
export type TodaySummary = z.infer<typeof todaySchema>;

/** Error raised when a PostgreSQL RPC fails. Preserves the SQLSTATE code without leaking record data. */
export class DatabaseError extends Error {
  readonly code: string;
  constructor(name: string, code: string) {
    super(`Database function ${name} failed (${code || "no code"})`);
    this.name = "DatabaseError";
    this.code = code;
  }
}

/**
 * Runs one database function as the signed-in user and checks the shape of its answer.
 * For a visitor of the public sample it runs as the sample account, and only if it just reads.
 */
export async function call<T>(schema: z.ZodType<T>, name: string, args?: Record<string, unknown>): Promise<T> {
  // Checking a passport is open to everyone and never depends on the sample.
  const visitor = name !== "passport_check" && (await isVisitor());
  if (visitor && !VISITOR_READS.has(name)) throw new DatabaseError(name, "42501");
  const supabase = visitor ? await sampleClient() : await supabaseServer();
  if (!supabase) throw new DatabaseError(name, "");
  const { data, error } = await supabase.rpc(name, args);
  // The code alone, because the message can quote what was being saved.
  if (error) throw new DatabaseError(name, error.code || "");
  return schema.parse(data);
}

export type TurnInput = { kind: "voice" | "typed" | "tap"; language: Language; text: string };
const turnArgs = (input: TurnInput) => ({ p_input_kind: input.kind, p_language: input.language, p_input_text: input.text });

export const paymentBook = () => call(bookSchema, "payment_book");
export const todaySummary = () => call(todaySchema, "today_summary");

export const recordTurn = (input: TurnInput, status: "needs_clarification" | "failed", reason: string) =>
  call(z.uuid(), "record_turn", { ...turnArgs(input), p_status: status, p_reason: reason });

export const openConversation = () => call(openSchema, "open_conversation");
export const cancelConversation = async () => void (await call(z.unknown(), "cancel_conversation"));

/** Which conversation a step continues. The database refuses it if anything changed since it was read. */
export type Place = { open: OpenConversation | null; restart: boolean };
const placeArgs = ({ open, restart }: Place) => ({ p_conversation_id: open?.id ?? null, p_version: open?.version ?? null, p_restart: restart });

export const askQuestion = (input: TurnInput, place: Place, draft: Draft, question: Question, options: Option[]) =>
  call(askedSchema, "ask_question", {
    ...placeArgs(place),
    ...turnArgs(input),
    p_kind: draft.kind,
    p_customer_id: draft.customerId,
    p_order_id: draft.orderId,
    p_item: draft.item,
    p_amount_paise: draft.amountPaise,
    p_as_advance: draft.asAdvance,
    p_question: question,
    p_options: options,
  });

export const proposeStep = (input: TurnInput, place: Place, draft: Draft, restAsAdvance: boolean) =>
  call(proposalSchema, "propose_step", {
    ...placeArgs(place),
    ...turnArgs(input),
    p_kind: draft.kind,
    p_customer_id: draft.customerId,
    p_order_id: draft.orderId,
    p_amount_paise: draft.amountPaise,
    p_rest_as_advance: restAsAdvance,
  });

export const confirmTurn = (turnId: string) => call(decisionSchema, "confirm_turn", { p_turn_id: turnId });
export const cancelTurn = (turnId: string) => call(decisionSchema, "cancel_turn", { p_turn_id: turnId });
export const correctTurn = (turnId: string) => call(decisionSchema, "correct_turn", { p_turn_id: turnId });

export const recentEntries = () => call(z.array(entrySchema), "recent_entries");
/** Compares the figures she saw inside the same transaction that takes the entry back. */
export const reverseTurn = (turnId: string, reason: ReversalReason, seen: ExpectedSnapshot) =>
  call(reversalSchema, "reverse_turn", {
    p_turn_id: turnId,
    p_reason: reason,
    p_balance_paise: seen.balanceBeforePaise,
    p_advance_paise: seen.advanceBeforePaise,
  });

export async function resetDemo(): Promise<void> {
  // It returns nothing, and how "nothing" arrives is up to the API. An error still throws.
  await call(z.unknown(), "reset_demo");
}
