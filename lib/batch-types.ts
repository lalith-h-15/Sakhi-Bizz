import type { Unit } from "./catalogue";
import type { Category, EventKind, Method } from "./events";

/** One event as she can see and change it. Amounts are paise and days are Indian business days. */
export type BookEvent = {
  type: EventKind;
  name: string | null;
  latin: string | null;
  item: string | null;
  /** Thousandths. Missing or null when she did not say how many. */
  quantityMilli?: number | null;
  amountPaise: number | null;
  isAdvance: boolean;
  /** Null when she said a day that could not be worked out. */
  on: string | null;
  dueOn: string | null;
  category: Category | null;
  purpose: "business" | "personal" | "unsure";
  method: Method | null;
};

export type BatchQuestion =
  | { ask: "who" | "amount" | "item" | "day" | "business" | "wait_order" }
  | { ask: "which_customer" | "same_person" | "not_known" | "known_already" | "which_order" | "no_order" | "no_advance" | "nothing_to_refund"; name: string }
  | { ask: "too_much"; name: string; balancePaise: number }
  | { ask: "advance_too_much" | "refund_from"; name: string; availablePaise: number }
  | { ask: "duplicate"; savedAt: string | null };

/** One button. The browser sends back only its number. */
export type BatchChoice =
  | { customer: string }
  | { newCustomer: string }
  | { order: { item: string; balancePaise: number } }
  | { noOrder: true }
  | { split: { item: string; orderPaise: number; advancePaise: number } }
  | { useAll: number }
  | { another: true }
  | { leaveOut: true }
  | { business: true }
  | { paidSale: { item: string; amountPaise: number } }
  /** From her price list, with what it costs in this quantity. */
  | { listed: { name: string; paise: number } }
  | { refundOrder: { item: string; leftPaise: number } };

export type BatchItem = {
  id: string;
  event: BookEvent;
  who: { label: string; isNew: boolean } | null;
  /** The order this belongs to. */
  order: string | null;
  /** What it is on her price list, and what it costs there on that day. */
  listed?: { name: string; unit: Unit; paise: number | null } | null;
  /** What the records will say after everything ready on this list is saved. Worked out by code. */
  balanceAfterPaise: number | null;
  /** The part of a payment that belongs to no order. */
  creditPaise: number;
  question: BatchQuestion | null;
  /** Answers to the question or, without a question, another way to save this. */
  choices: BatchChoice[];
};
export type Batch = { id: string; version: number; heard: string | null; items: BatchItem[]; unclear: string[] };

/** What the form or a voice reading sends in. */
export type SavedLine = { turnId: string; kind: EventKind; customerName: string | null; item: string | null; amountPaise: number; on: string };
export type BatchReply =
  | { state: "batch"; batch: Batch | null }
  | { state: "batch_saved"; saved: SavedLine[]; again: boolean; batch: Batch | null }
  | { state: "batch_refused"; why: string; itemId: string; batch: Batch | null }
  | { state: "batch_changed"; batch: Batch | null };
