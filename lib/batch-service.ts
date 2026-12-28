import "server-only";
import { afterSaving, resolveBatch, type Book, type StoredItem } from "./batch";
import type { Batch, BatchReply } from "./batch-types";
import { batchContext, confirmBatch, saveBatch, type BatchContext } from "./book";
import type { Language } from "./languages";

type Place = { id: string; version: number };

function show(place: Place, items: StoredItem[], book: Book, unclear: string[] = []): Batch | null {
  if (items.length === 0) return null;
  return { ...place, heard: items.at(-1)!.said || null, items: resolveBatch(items, book).map(({ view }) => view), unclear };
}

/** The list that is waiting for her, worked out from the records as they are now. */
export function openBatch(context: BatchContext): Batch | null {
  return context.batch && show(context.batch, context.batch.items, context);
}

/** Puts a changed list in place of the old one. Null when the old one changed in the meantime. */
export async function putBatch(place: Place | null, items: StoredItem[], book: Book, language: Language, unclear: string[] = []): Promise<{ batch: Batch | null } | null> {
  if (!place && items.length === 0) return { batch: null };
  const resolved = resolveBatch(items, book);
  const saved = await saveBatch(place, language, items.map((item, at) => ({ ...item, post: resolved[at]!.post })));
  if (saved.result === "stale") return null;
  return { batch: saved.result === "saved" ? show(saved, items, book, unclear) : null };
}

/** Saves the entries she confirmed. Everything is worked out again first, and the database checks it once more. */
export async function saveChosen(place: Place, ids: string[], language: Language): Promise<BatchReply> {
  const before = await batchContext();
  let current = place;
  if (before.batch?.id === place.id && before.batch.version === place.version) {
    const { items } = before.batch;
    const resolved = resolveBatch(items, before);
    if (ids.some((id) => !resolved.some(({ view, post }) => view.id === id && post))) return { state: "batch_changed", batch: openBatch(before) };
    const saved = await saveBatch(place, language, items.map((item, at) => ({ ...item, post: resolved[at]!.post })));
    if (saved.result === "saved") current = saved;
  }
  // When the list was already saved, for example because the first answer got lost, this says so and saves nothing again.
  const reply = await confirmBatch(current.id, current.version, ids);
  const after = await batchContext();
  if (reply.result === "refused") return { state: "batch_refused", why: reply.why, itemId: reply.itemId, batch: openBatch(after) };
  if (!("entries" in reply)) return { state: "batch_changed", batch: openBatch(after) };

  let batch = openBatch(after);
  if (after.batch) {
    const rest = await putBatch(after.batch, afterSaving(after.batch.items, reply.entries), after, language);
    batch = rest ? rest.batch : openBatch(await batchContext());
  }
  return {
    state: "batch_saved",
    again: reply.result === "already_saved",
    saved: reply.entries.map(({ turnId, kind, customerName, item, amountPaise, on }) => ({ turnId, kind, customerName, item, amountPaise, on })),
    batch,
  };
}
