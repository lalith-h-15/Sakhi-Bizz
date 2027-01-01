import type { BatchReply, BookEvent } from "./batch-types";
import type { Language } from "./languages";
import { patientFetch } from "./patient-fetch";
import type { DecisionReply, Entry, ExpectedSnapshot, Open, ReversalReason, ReversalReply, Step, TurnError, TurnReply } from "./turn-types";

const TURN_ERRORS: readonly TurnError[] = ["ai_busy", "ai_failed", "setup", "save_failed", "signed_out", "bad_input", "offline", "changed"];

/** A visitor of the public sample sends nothing. The server refuses it too; this only says so in plain words. */
export const BLOCKED_EVENT = "sakhibiz:blocked";
let visitorMode = false;
export const setVisitorMode = (on: boolean) => void (visitorMode = on);

/** Null means that no answer came. What was sent may still have arrived. */
export async function post(url: string, body?: object): Promise<{ ok: boolean; body: Record<string, unknown> } | null> {
  if (visitorMode) {
    window.dispatchEvent(new Event(BLOCKED_EVENT));
    return { ok: false, body: { error: "demo_readonly" } };
  }
  try {
    const init = { method: "POST", ...(body && { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) };
    const { response, body: json } = await patientFetch(url, init, 55_000);
    return json && typeof json === "object" ? { ok: response.ok, body: json as Record<string, unknown> } : null;
  } catch {
    return null;
  }
}

/** `open` comes with "changed": what is really waiting now. */
type TurnFailure = { error: TurnError; open?: Open | null };

/** `again` says that she corrected the words of the last recording, so they take the place of the old ones. */
export const sendTurn = (text: string, language: Language, kind: "voice" | "typed", again = false) => step({ text, language, kind, ...(again && { again }) });
/** Sends only the number of the choice and which question it was under. */
export const sendChoice = (choice: number, { id, version }: Step, language: Language) => step({ choice, step: { id, version }, language });

async function step(body: object): Promise<TurnReply | TurnFailure> {
  const reply = await post("/api/turns", body);
  if (!reply) return { error: "offline" };
  if (typeof reply.body.state === "string") return reply.body as TurnReply;
  const error = TURN_ERRORS.find((known) => known === reply.body.error) ?? "setup";
  return error === "changed" ? { error, open: reply.body.open as Open | null } : { error };
}

/** Sends the turn id (plus the balance/advance snapshot seen on screen for Confirm). Never sends an amount to save. */
export async function decideTurn(
  turnId: string,
  action: "confirm" | "correct" | "cancel",
  expected?: ExpectedSnapshot,
): Promise<DecisionReply | "unknown" | "signed_out"> {
  const body = action === "confirm" && expected ? { expected } : undefined;
  const reply = await post(`/api/turns/${encodeURIComponent(turnId)}/${action}`, body);
  if (reply?.body.error === "signed_out") return "signed_out";
  return reply && typeof reply.body.result === "string" ? (reply.body as DecisionReply) : "unknown";
}

/** Takes back something she confirmed. Sends why, and the figures she saw. Never an amount to change. */
export async function sendReversal(entry: Entry, reason: ReversalReason): Promise<ReversalReply | "unknown" | "signed_out"> {
  const expected: ExpectedSnapshot = { balanceBeforePaise: entry.balanceBeforePaise, advanceBeforePaise: entry.advanceBeforePaise };
  const reply = await post(`/api/turns/${encodeURIComponent(entry.turnId)}/reverse`, { reason, expected });
  if (reply?.body.error === "signed_out") return "signed_out";
  return reply && typeof reply.body.result === "string" ? (reply.body as ReversalReply) : "unknown";
}

type Place = { id: string; version: number };
/** What she filled in. The name decides the customer, unless she picked one herself. */
export type FormEvent = Pick<BookEvent, "type" | "name" | "item" | "amountPaise" | "on" | "dueOn" | "category" | "method" | "quantityMilli">;
export type BatchWish =
  | { action: "add"; batch: Place | null; event: FormEvent; advancePaise: number | null; customerId: string | null }
  | { action: "edit"; batch: Place; id: string; event: FormEvent; customerId: string | null }
  | { action: "answer"; batch: Place; id: string; index: number; choice: object }
  | { action: "drop"; batch: Place; id: string }
  | { action: "cancel"; batch: Place }
  | { action: "confirm"; batch: Place; ids: string[] };

export async function sendBatch(wish: BatchWish, language: Language): Promise<BatchReply | { error: TurnError }> {
  const reply = await post("/api/batch", { ...wish, language });
  if (!reply) return { error: "offline" };
  if (typeof reply.body.state === "string") return reply.body as BatchReply;
  return { error: TURN_ERRORS.find((known) => known === reply.body.error) ?? "setup" };
}

export async function sendCancelConversation(): Promise<boolean> {
  return (await post("/api/conversation/cancel"))?.ok ?? false;
}

export async function sendReset(): Promise<boolean> {
  return (await post("/api/demo/reset"))?.ok ?? false;
}

export async function sendDemoSeed(): Promise<boolean> {
  return (await post("/api/demo/seed"))?.ok ?? false;
}
