import "server-only";
import { z } from "zod";
import { readBoundedBody } from "./bounded-body";
import { cancelTurn, confirmTurn, correctTurn, openConversation, reverseTurn } from "./ledger";
import { currentUserId } from "./supabase/server";
import { REVERSAL_REASONS } from "./turn-types";

const MAX_CONFIRM_BODY_BYTES = 1_024;
const confirmSnapshotSchema = z.object({
  expected: z.object({
    balanceBeforePaise: z.number().int().nonnegative().nullable(),
    advanceBeforePaise: z.number().int().nonnegative(),
  }),
});

const reversalRequestSchema = confirmSnapshotSchema.extend({ reason: z.enum(REVERSAL_REASONS) });

/**
 * Confirm, Correct and Cancel take the turn id from the address.
 * Any amount/order/customer fields sent by the browser are ignored.
 * For Confirm, `expected` (balance/advance shown on screen) is mandatory and fails
 * closed with 400 bad_input if missing or malformed. Stale proposals return 409 with
 * the refreshed card before calling confirm_turn(), which remains authoritative.
 */
export async function decide(
  action: "confirm" | "correct" | "cancel",
  params: Promise<{ id: string }>,
  request?: Request,
): Promise<Response> {
  try {
    if (!(await currentUserId())) return Response.json({ error: "signed_out" }, { status: 401 });
    const id = z.uuid().safeParse((await params).id);
    if (!id.success) return Response.json({ result: "not_found" }, { status: 404 });

    if (action === "confirm") {
      if (!request) return Response.json({ error: "bad_input" }, { status: 400 });
      const raw = await readBoundedBody(request, MAX_CONFIRM_BODY_BYTES);
      if (!raw) return Response.json({ error: "bad_input" }, { status: 400 });
      const parsed = confirmSnapshotSchema.safeParse(await new Response(raw).json().catch(() => null));
      if (!parsed.success) return Response.json({ error: "bad_input" }, { status: 400 });

      const { expected } = parsed.data;
      const open = await openConversation();
      if (open?.card && open.card.turnId === id.data) {
        if (
          open.card.balanceBeforePaise !== expected.balanceBeforePaise ||
          open.card.advanceBeforePaise !== expected.advanceBeforePaise
        ) {
          return Response.json({ result: "stale", card: open.card }, { status: 409 });
        }
      }
    }

    const reply = await { confirm: confirmTurn, correct: correctTurn, cancel: cancelTurn }[action](id.data);
    return Response.json(reply, { status: reply.result === "not_found" ? 404 : 200 });
  } catch (error) {
    console.error(`Could not ${action} a turn`, { name: error instanceof Error ? error.name : "unknown" });
    return Response.json({ error: "setup" }, { status: 500 });
  }
}

/**
 * Takes back an entry she confirmed earlier. It needs a reason and the figures she saw, and fails closed
 * without them. The database compares the figures and marks the entry. It never deletes anything.
 */
export async function takeBack(params: Promise<{ id: string }>, request: Request): Promise<Response> {
  try {
    if (!(await currentUserId())) return Response.json({ error: "signed_out" }, { status: 401 });
    const id = z.uuid().safeParse((await params).id);
    if (!id.success) return Response.json({ result: "not_found" }, { status: 404 });
    const raw = await readBoundedBody(request, MAX_CONFIRM_BODY_BYTES);
    const parsed = raw && reversalRequestSchema.safeParse(await new Response(raw).json().catch(() => null));
    if (!parsed?.success) return Response.json({ error: "bad_input" }, { status: 400 });

    const reply = await reverseTurn(id.data, parsed.data.reason, parsed.data.expected);
    const status = { reversed: 200, already_reversed: 200, stale: 409, advance_in_use: 409, blocked: 409, not_found: 404 }[reply.result];
    return Response.json(reply, { status });
  } catch (error) {
    console.error("Could not reverse a turn", { name: error instanceof Error ? error.name : "unknown" });
    return Response.json({ error: "setup" }, { status: 500 });
  }
}
