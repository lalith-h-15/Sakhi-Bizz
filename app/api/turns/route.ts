import { z } from "zod";
import { readBoundedBody } from "@/lib/bounded-body";
import { choose, contextOf, hear, readSimply, viewOf, type Next } from "@/lib/converse";
import { env } from "@/lib/env";
import { extractPayment } from "@/lib/gemini";
import { LANGUAGES } from "@/lib/languages";
import { askQuestion, openConversation, paymentBook, proposeStep, recordTurn, type OpenConversation, type TurnInput } from "@/lib/ledger";
import { checkRateLimit } from "@/lib/rate-limit";
import { removePrivateNumbers } from "@/lib/redact";
import { currentUserId } from "@/lib/supabase/server";
import type { Open, TurnError, TurnReply } from "@/lib/turn-types";

export const maxDuration = 60;
const MAX_REQUEST_BYTES = 8_000;

const language = z.enum(LANGUAGES);
const requestSchema = z.union([
  z.strictObject({ text: z.string().trim().min(1).max(500), language, kind: z.enum(["voice", "typed"]) }),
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

    let [open, book] = await Promise.all([openConversation(), paymentBook()]);

    if ("choice" in said) {
      const current = open?.id === said.step.id && open.version === said.step.version ? open : null;
      const next = current && choose(current, said.choice, book);
      if (!current || !next) return fail("changed", 409, viewOf(open));
      const tapped = current.options[said.choice]!.show;
      const input: TurnInput = { kind: "tap", language: said.language, text: "label" in tapped ? tapped.label : "order" in tapped ? tapped.order.item : Object.keys(tapped)[0]! };
      return (await take(input, current, next)) ?? fail("changed", 409, viewOf(await openConversation()));
    }

    const input: TurnInput = { ...said, text: removePrivateNumbers(said.text) };
    let heard = open && readSimply(input.text, open, book);
    if (!heard) {
      const ai = await extractPayment({
        text: input.text,
        context: contextOf(open),
        apiKey: env("GEMINI_API_KEY"),
        baseUrl: process.env.GEMINI_BASE_URL,
      });
      if (!ai.ok) {
        await recordTurn(input, "failed", `ai_${ai.error}`);
        return fail(ai.error === "busy" ? "ai_busy" : ai.error === "setup" ? "setup" : "ai_failed", 502);
      }
      heard = ai.extraction;
      // The AI can take seconds. Money may have moved meanwhile.
      book = await paymentBook();
    }

    const done = await take(input, open, hear(open, heard, book));
    if (done) return done;
    // Something changed in between, for example on another phone. Look again, once.
    [open, book] = await Promise.all([openConversation(), paymentBook()]);
    return (await take(input, open, hear(open, heard, book))) ?? fail("changed", 409, viewOf(await openConversation()));
  } catch (error) {
    console.error("Turn route failed", { name: error instanceof Error ? error.name : "unknown" });
    return fail("setup", 500);
  }
}
