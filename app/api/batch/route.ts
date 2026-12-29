import { z } from "zod";
import { answerItem, dropItem, editItem, resolveBatch, type StoredItem } from "@/lib/batch";
import { openBatch, putBatch, saveChosen } from "@/lib/batch-service";
import type { BatchReply, BookEvent } from "@/lib/batch-types";
import { batchContext } from "@/lib/book";
import { readBoundedBody } from "@/lib/bounded-body";
import { addDays, isDay } from "@/lib/dates";
import { CATEGORIES, EVENT_KINDS, METHODS } from "@/lib/events";
import { LANGUAGES } from "@/lib/languages";
import { MAX_PAISE } from "@/lib/money";
import { checkRateLimit } from "@/lib/rate-limit";
import { removePrivateNumbers } from "@/lib/redact";
import { currentUserId } from "@/lib/supabase/server";

const MAX_REQUEST_BYTES = 8_000;
const MAX_ITEMS = 40;

const text = z.string().trim().max(80).transform((value) => removePrivateNumbers(value) || null).nullable();
const day = z.string().refine(isDay).nullable();
/** What she filled in herself. It goes through the same checks as something she said. */
const eventSchema = z.strictObject({
  type: z.enum(EVENT_KINDS),
  name: text,
  item: text,
  quantityMilli: z.number().int().min(1).max(100_000_000).nullable().optional(),
  amountPaise: z.number().int().min(1).max(MAX_PAISE).nullable(),
  on: day,
  dueOn: day,
  category: z.enum(CATEGORIES).nullable(),
  method: z.enum(METHODS).nullable(),
});
const place = z.strictObject({ id: z.uuid(), version: z.number().int() });
const base = { language: z.enum(LANGUAGES) };
const requestSchema = z.discriminatedUnion("action", [
  z.strictObject({ ...base, action: z.literal("add"), batch: place.nullable(), event: eventSchema, advancePaise: z.number().int().min(1).max(MAX_PAISE).nullable(), customerId: z.uuid().nullable() }),
  z.strictObject({ ...base, action: z.literal("edit"), batch: place, id: z.uuid(), event: eventSchema, customerId: z.uuid().nullable() }),
  // The choice itself comes along, so a tap can never mean another choice than the one on her screen.
  z.strictObject({ ...base, action: z.literal("answer"), batch: place, id: z.uuid(), index: z.number().int().min(0).max(200), choice: z.record(z.string(), z.unknown()) }),
  z.strictObject({ ...base, action: z.literal("drop"), batch: place, id: z.uuid() }),
  z.strictObject({ ...base, action: z.literal("cancel"), batch: place }),
  z.strictObject({ ...base, action: z.literal("confirm"), batch: place, ids: z.array(z.uuid()).min(1).max(MAX_ITEMS) }),
]);

const fail = (error: string, status: number) => Response.json({ error }, { status });
const reply = (body: BatchReply) => Response.json(body, { status: body.state === "batch_changed" ? 409 : 200 });

/** Everything she does with the review list. Only "confirm" saves something in her book. */
export async function POST(request: Request) {
  try {
    const userId = await currentUserId();
    if (!userId) return fail("signed_out", 401);
    const limit = checkRateLimit(`batch:${userId}`, 120, 60_000);
    if (!limit.ok) return Response.json({ error: "ai_busy" }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } });
    const body = await readBoundedBody(request, MAX_REQUEST_BYTES);
    if (!body) return fail("bad_input", 413);
    const parsed = requestSchema.safeParse(await new Response(body).json().catch(() => null));
    if (!parsed.success) return fail("bad_input", 400);
    const wish = parsed.data;

    if (wish.action === "confirm") return reply(await saveChosen(wish.batch, wish.ids, wish.language));

    const context = await batchContext();
    if ((context.batch?.id ?? null) !== (wish.batch?.id ?? null) || (context.batch?.version ?? null) !== (wish.batch?.version ?? null)) {
      return reply({ state: "batch_changed", batch: openBatch(context) });
    }
    const items = context.batch?.items ?? [];
    const newId = () => crypto.randomUUID();
    let next: StoredItem[] | null;

    if (wish.action === "add" || wish.action === "edit") {
      const { event } = wish;
      const latest = addDays(context.today, 730);
      if ((event.on && (event.on > context.today || event.on < addDays(context.today, -3650))) || (event.dueOn && event.dueOn > latest)) return fail("bad_input", 400);
      // Choosing "expense" in the form is her own word that it was for the business.
      const full: BookEvent = {
        ...event, latin: null, isAdvance: false, purpose: "business", on: event.on ?? context.today,
        category: event.type === "expense" ? (event.category ?? "other") : null, dueOn: event.type === "order" ? event.dueOn : null,
      };
      if (wish.action === "edit") next = editItem(items, wish.id, full, wish.customerId);
      else {
        const item: StoredItem = { id: newId(), said: "", inputKind: "typed", event: full, picks: wish.customerId ? { customerId: wish.customerId } : {}, forItem: null };
        next = [...items, item];
        if (event.type === "order" && wish.advancePaise !== null) {
          next.push({ ...item, id: newId(), event: { ...full, type: "payment", amountPaise: wish.advancePaise, isAdvance: true, dueOn: null }, forItem: item.id });
        }
        if (next.length > MAX_ITEMS) return fail("bad_input", 400);
      }
    } else if (wish.action === "answer") {
      const at = items.findIndex(({ id }) => id === wish.id);
      const shown = at < 0 ? undefined : resolveBatch(items, context)[at]!.options[wish.index]?.show;
      if (!shown || !sameChoice(shown, wish.choice)) return reply({ state: "batch_changed", batch: openBatch(context) });
      next = answerItem(items, wish.id, wish.index, context, newId);
    } else next = wish.action === "drop" ? dropItem(items, wish.id) : [];

    const put = next && (await putBatch(context.batch, next, context, wish.language));
    if (!put) return reply({ state: "batch_changed", batch: openBatch(await batchContext()) });
    return reply({ state: "batch", batch: put.batch });
  } catch (error) {
    console.error("Batch route failed", { name: error instanceof Error ? error.name : "unknown" });
    return fail("setup", 500);
  }
}

function sameChoice(a: unknown, b: unknown): boolean {
  if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) return a === b;
  const [left, right] = [Object.entries(a), Object.entries(b)];
  return left.length === right.length && left.every(([key, value]) => sameChoice(value, (b as Record<string, unknown>)[key]));
}
