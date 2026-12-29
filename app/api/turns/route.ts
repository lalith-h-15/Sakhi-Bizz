import { z } from "zod";
import { readEvents, unclearParts, type StoredItem } from "@/lib/batch";
import { openBatch, putBatch } from "@/lib/batch-service";
import { batchContext, type BatchContext } from "@/lib/book";
import { readBoundedBody } from "@/lib/bounded-body";
import { choose, contextOf, hear, readSimply, viewOf, type Next } from "@/lib/converse";
import { env } from "@/lib/env";
import { asConversation, type Extraction, type Said } from "@/lib/events";
import { understand } from "@/lib/gemini";
import { LANGUAGES } from "@/lib/languages";
import { askQuestion, openConversation, paymentBook, proposeStep, recordTurn, type BookCustomer, type OpenConversation, type TurnInput } from "@/lib/ledger";
import { checkRateLimit } from "@/lib/rate-limit";
import { removePrivateNumbers } from "@/lib/redact";
import { findCustomers, words } from "@/lib/resolve";
import { currentUserId } from "@/lib/supabase/server";
import type { Open, TurnError, TurnReply } from "@/lib/turn-types";

export const maxDuration = 60;
const MAX_REQUEST_BYTES = 8_000;

const language = z.enum(LANGUAGES);
const requestSchema = z.union([
  z.strictObject({ text: z.string().trim().min(1).max(1000), language, kind: z.enum(["voice", "typed"]), again: z.literal(true).optional() }),
  // A tap: only the number of the choice, and which question it was under.
  z.strictObject({ choice: z.number().int().min(0).max(99), step: z.strictObject({ id: z.uuid(), version: z.number().int() }), language }),
]);

function fail(error: TurnError, status: number, open?: Open | null) {
  return Response.json({ error, ...(open !== undefined && { open }) }, { status });
}
const reply = (body: TurnReply) => Response.json(body);

/** Stores the step and answers the screen. Null when the records changed since they were read. */
async function take(input: TurnInput, open: OpenConversation | null, next: Next): Promise<Response | null> {
  if ("aside" in next) {
    const question = next.aside ?? open!.question!;
    await recordTurn(input, "needs_clarification", question.ask);
    const waiting = viewOf(open);
    if (!next.aside && waiting && "question" in waiting) return reply({ state: "needs_clarification", startedOver: false, ...waiting });
    return reply({ state: "aside", question, open: waiting });
  }
  const { draft, restart } = next;
  const place = { open, restart };
  if ("question" in next) {
    const asked = await askQuestion(input, place, draft, next.question, next.options);
    if (asked.result === "stale") return null;
    const step = { id: asked.id, version: asked.version };
    return reply({ state: "needs_clarification", startedOver: restart, question: next.question, choices: next.options.map(({ show }) => show), step });
  }
  // The database checks the customer, the order, the balance and the advance again.
  const proposal = await proposeStep(input, place, draft, next.propose.restAsAdvance);
  if (proposal.result === "proposed") return reply({ state: "pending_confirmation", startedOver: restart, card: proposal.card });
  if (proposal.result === "bad_amount") throw new Error("Proposal refused (bad_amount)");
  return null;
}

/** One payment by a customer she already has goes on as a conversation. Anything else belongs on the review list. */
function talksAbout(said: Said, open: OpenConversation | null, book: BookCustomer[]): Extraction | null {
  const one = asConversation(said);
  if (!one || one.intent === "other") return said.unclear.length > 0 ? null : one;
  const named = words(one.customer_name ?? one.customer_name_latin).length > 0;
  const matches = findCustomers([one.customer_name, one.customer_name_latin], book);
  if (one.intent === "answer") return open && named && matches.length === 0 && one.other_one === "none" ? null : one;
  if (named ? matches.length === 0 : book.length === 0) return null;
  // Money from someone who owes nothing needs no question. The list shows where it goes.
  if (!open && matches.length === 1 && matches[0]!.orders.length === 0 && one.intent === "payment") return null;
  return one;
}

/** Puts everything she reported on the review list. Saves nothing in her book. */
async function onList(input: TurnInput, said: Said, open: OpenConversation | null, context: BatchContext, again: boolean): Promise<Response> {
  const kind = input.kind === "voice" ? "voice" : "typed";
  let { events } = said;
  // "Who paid?" was answered with a new name. What was known already comes along.
  const [first] = events;
  if (open && !context.batch && events.length === 1 && first?.type === "answer" && open.kind === "payment") {
    const known = open.amountPaise === null ? null : `${Math.floor(open.amountPaise / 100)}.${String(open.amountPaise % 100).padStart(2, "0")}`;
    events = [{ ...first, type: "payment", amount_rupees: first.amount_rupees ?? known, item: first.item ?? open.item, is_advance: first.is_advance || open.asAdvance }];
  }
  const added = readEvents(events, input.text, kind, context.today, () => crypto.randomUUID());
  const unclear = unclearParts(said);
  let items: StoredItem[] = context.batch?.items ?? [];
  // She corrected her words. What came from the old words goes away.
  const last = items.at(-1)?.said;
  if (again && last && added.length > 0) items = items.filter((item) => item.said !== last);
  if (added.length === 0 || items.length + added.length > 40) {
    await recordTurn(input, "needs_clarification", "unsupported");
    return Response.json({ state: "batch_aside", batch: openBatch(context), unclear, full: added.length > 0 });
  }
  const put = (await putBatch(context.batch, [...items, ...added], context, input.language, unclear)) ?? (await retry());
  return put ? Response.json({ state: "batch", batch: put.batch }) : Response.json({ state: "batch_changed", batch: openBatch(await batchContext()) }, { status: 409 });

  async function retry() {
    const now = await batchContext();
    return putBatch(now.batch, [...(now.batch?.items ?? []), ...added], now, input.language, unclear);
  }
}

/** Her words or a tap in, a card or one question out. Nothing here can save a payment. */
export async function POST(request: Request) {
  try {
    const userId = await currentUserId();
    if (!userId) return fail("signed_out", 401);
    const limit = checkRateLimit(`turns:${userId}`, 60, 60_000);
    if (!limit.ok) {
      return Response.json({ error: "ai_busy" }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } });
    }

    const body = await readBoundedBody(request, MAX_REQUEST_BYTES);
    if (!body) return fail("bad_input", 413);
    const parsed = requestSchema.safeParse(await new Response(body).json().catch(() => null));
    if (!parsed.success) return fail("bad_input", 400);
    const said = parsed.data;

    let [open, book, context] = await Promise.all([openConversation(), paymentBook(), batchContext()]).catch((error) => {
      console.error("Turn route failed reading records", { name: error instanceof Error ? error.name : "unknown" });
      throw Object.assign(new Error("records_unavailable"), { code: "save_failed" });
    });

    if ("choice" in said) {
      const current = open?.id === said.step.id && open.version === said.step.version ? open : null;
      const next = current && choose(current, said.choice, book);
      if (!current || !next) return fail("changed", 409, viewOf(open));
      const tapped = current.options[said.choice]!.show;
      const input: TurnInput = { kind: "tap", language: said.language, text: "label" in tapped ? tapped.label : "order" in tapped ? tapped.order.item : Object.keys(tapped)[0]! };
      return (await take(input, current, next)) ?? fail("changed", 409, viewOf(await openConversation()));
    }

    const input: TurnInput = { kind: said.kind, language: said.language, text: removePrivateNumbers(said.text) };
    // While a list is waiting, everything she says goes onto that list.
    if (context.batch) open = null;
    let heard: Extraction | null = open && readSimply(input.text, open, book);
    if (!heard) {
      let apiKey: string;
      try {
        apiKey = env("GEMINI_API_KEY");
      } catch {
        console.error("Turn route missing GEMINI_API_KEY");
        return fail("setup", 500);
      }
      const ai = await understand({
        text: input.text,
        context: contextOf(open),
        apiKey,
        baseUrl: process.env.GEMINI_BASE_URL,
      });
      if (!ai.ok) {
        await recordTurn(input, "failed", `ai_${ai.error}`).catch((error) => {
          console.error("Could not record failed turn", { name: error instanceof Error ? error.name : "unknown" });
        });
        return fail(ai.error === "busy" ? "ai_busy" : ai.error === "setup" ? "setup" : "ai_failed", 502);
      }
      // The AI can take seconds. Money may have moved meanwhile.
      [book, context] = await Promise.all([paymentBook(), batchContext()]).catch((error) => {
        console.error("Turn route failed refreshing records", { name: error instanceof Error ? error.name : "unknown" });
        throw Object.assign(new Error("records_unavailable"), { code: "save_failed" });
      });
      heard = context.batch ? null : talksAbout(ai.said, open, book);
      if (!heard) return await onList(input, ai.said, open, context, said.again === true);
    }

    const done = await take(input, open, hear(open, heard, book));
    if (done) return done;
    // Something changed in between, for example on another phone. Look again, once.
    [open, book] = await Promise.all([openConversation(), paymentBook()]);
    return (await take(input, open, hear(open, heard, book))) ?? fail("changed", 409, viewOf(await openConversation()));
  } catch (error) {
    console.error("Turn route failed", { name: error instanceof Error ? error.name : "unknown" });
    return fail("save_failed", 500);
  }
}
