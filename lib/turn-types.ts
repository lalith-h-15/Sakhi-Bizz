import type { Batch } from "./batch-types";
import type { Category, EventKind, Method } from "./events";

/** What the server tells the screen. Amounts are paise, worked out by the server or the database. */
type Kind = "payment" | "use_advance";

export type Card = {
  turnId: string;
  kind: Kind;
  customerName: string;
  customerNote: string | null;
  /** Null when all of the money is an advance. The balances are then null too. */
  item: string | null;
  amountPaise: number;
  /** The part that goes to the order. The rest of a payment is an advance. */
  orderPaise: number;
  balanceBeforePaise: number | null;
  balanceAfterPaise: number | null;
  advanceBeforePaise: number;
  advanceAfterPaise: number;
};

export type Saved = {
  /** Null when an advance was used, because no new money came in. */
  paymentId: string | null;
  kind: Kind;
  customerName: string;
  customerNote: string | null;
  item: string | null;
  amountPaise: number;
  orderPaise: number;
  balancePaise: number | null;
  advancePaise: number;
};

export type Question =
  | { ask: "customer" }
  | { ask: "unknown_customer"; name: string }
  | { ask: "which_customer"; name: string; choices: string[] }
  | { ask: "nothing_owed"; name: string }
  | { ask: "which_order"; name: string; choices: string[] }
  | { ask: "amount"; name: string }
  | { ask: "too_much"; name: string; balancePaise: number }
  | { ask: "whose_advance" }
  | { ask: "no_advance"; name: string }
  | { ask: "no_order_for_advance"; name: string }
  | { ask: "advance_too_much"; name: string; availablePaise: number }
  | { ask: "change" }
  | { ask: "tap_confirm" }
  | { ask: "one_payment" }
  | { ask: "unsupported" };

/** One button under a question. The browser sends back only its number. */
export type Choice =
  | { label: string }
  // With its balance, because she can have two orders for the same item.
  | { order: { item: string; balancePaise: number } }
  | { split: { item: string; orderPaise: number; advancePaise: number } }
  | { asAdvance: true }
  | { useAdvancePaise: number };

/** Which question a choice belongs to, so a tap on an old screen cannot answer a newer question. */
export type Step = { id: string; version: number };

export type OpenQuestion = { question: Question; choices: Choice[]; step: Step };
/** What is waiting for her: a card or a question. */
export type Open = { card: Card } | OpenQuestion;

export type TurnReply =
  | { state: "pending_confirmation"; card: Card; startedOver: boolean }
  | ({ state: "needs_clarification"; startedOver: boolean } & OpenQuestion)
  // It changed nothing. Whatever was waiting still is.
  | { state: "aside"; question: Question; open: Open | null }
  // Several events, or one that needs more than a payment card.
  | { state: "batch"; batch: Batch | null }
  | { state: "batch_aside"; batch: Batch | null; unclear: string[]; full: boolean }
  | { state: "batch_changed"; batch: Batch | null };

export type TurnError = "ai_busy" | "ai_failed" | "setup" | "save_failed" | "signed_out" | "bad_input" | "offline" | "changed";

export const REVERSAL_REASONS = ["wrong_amount", "wrong_customer", "wrong_order", "duplicate", "mistake"] as const;
export type ReversalReason = (typeof REVERSAL_REASONS)[number];

export const EVIDENCE_LEVELS = ["document_supported", "reconciled", "shg_attested"] as const;
export type EvidenceLevel = (typeof EVIDENCE_LEVELS)[number];
/** Why an entry cannot be taken back as it is. */
export const BLOCKED = ["advance_in_use", "order_has_money", "order_changed_since", "not_money"] as const;

/** Something she confirmed earlier. The balances say what taking it back would change now. */
export type Entry = {
  turnId: string;
  kind: EventKind;
  savedAt: string;
  /** The business day it belongs to, which can be before the day she told it. */
  on: string;
  seq: number;
  customerId: string | null;
  customerName: string | null;
  customerNote: string | null;
  orderId: string | null;
  item: string | null;
  amountPaise: number;
  orderPaise: number;
  /** The order total before this entry changed it. */
  beforePaise: number | null;
  method: Method | null;
  category: Category | null;
  balanceBeforePaise: number | null;
  balanceAfterPaise: number | null;
  advanceBeforePaise: number;
  advanceAfterPaise: number;
  /** Part of it is an advance that was used since. That use has to be taken back first. */
  advanceInUse: boolean;
  blocked: (typeof BLOCKED)[number] | null;
  /** Empty means that she said it herself and nothing else supports it. */
  evidence: EvidenceLevel[];
  receipt: string | null;
  reversed: { at: string; reason: ReversalReason } | null;
};

export type ReversalReply =
  | { result: "reversed" | "already_reversed" | "stale" | "advance_in_use" | "blocked"; entry: Entry }
  | { result: "not_found" };

export type ExpectedSnapshot = { balanceBeforePaise: number | null; advanceBeforePaise: number };

export type DecisionReply =
  | { result: "confirmed" | "already_confirmed"; payment: Saved }
  | { result: "stale"; card: Card }
  | { result: "over_balance"; balancePaise: number }
  | { result: "over_available"; availablePaise: number }
  | { result: "cancelled" | "not_pending" | "not_found" };
