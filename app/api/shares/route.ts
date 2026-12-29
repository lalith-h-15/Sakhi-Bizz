import { z } from "zod";
import { fail, guarded, readJson } from "@/lib/api";
import { answerReview, createShare, findReviewer, revokeShare } from "@/lib/records";
import { removePrivateNumbers } from "@/lib/redact";

const text = (most: number) => z.string().trim().max(most).transform((value) => removePrivateNumbers(value));
const schema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("find"), code: z.string().trim().min(4).max(20) }),
  z.strictObject({
    action: z.literal("create"), code: z.string().trim().min(4).max(20), purpose: text(120).refine((value) => value.length > 0), turnIds: z.array(z.uuid()).min(1).max(200),
    documents: z.boolean(), names: z.boolean(), days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
    /** She ticked what will be seen, and by whom. */
    agreed: z.literal(true),
  }),
  z.strictObject({ action: z.literal("end"), id: z.uuid() }),
  z.strictObject({ action: z.literal("answer"), id: z.uuid(), turnId: z.uuid(), note: text(300) }),
]);
const GOOD = new Set(["shared", "ended", "answered"]);

/** She decides who sees which entries, for how long, and can end it at any time. */
export async function POST(request: Request) {
  return guarded("shares", 30, async () => {
    const wish = schema.safeParse(await readJson(request, 12_000)).data;
    if (!wish) return fail("bad_input", 400);
    if (wish.action === "find") return Response.json({ reviewer: await findReviewer(wish.code) });
    const reply = wish.action === "create" ? await createShare(wish) : wish.action === "end" ? await revokeShare(wish.id) : await answerReview(wish.id, wish.turnId, wish.note);
    return Response.json(reply, { status: GOOD.has(reply.result) ? 200 : 409 });
  });
}
