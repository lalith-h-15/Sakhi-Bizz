import { z } from "zod";
import { fail, guarded, readJson } from "@/lib/api";
import { OUTCOMES, submitReview } from "@/lib/records";
import { removePrivateNumbers } from "@/lib/redact";

const schema = z.strictObject({
  shareId: z.uuid(), turnId: z.uuid(), outcome: z.enum(OUTCOMES),
  note: z.string().trim().max(300).transform((value) => removePrivateNumbers(value) || null).nullable(),
});

/** The database checks that this reviewer was given this entry, has opened it, and that the sharing still lasts. */
export async function POST(request: Request) {
  return guarded("reviews", 60, async () => {
    const wish = schema.safeParse(await readJson(request)).data;
    if (!wish) return fail("bad_input", 400);
    const reply = await submitReview(wish.shareId, wish.turnId, wish.outcome, wish.note);
    return Response.json(reply, { status: reply.result === "reviewed" ? 200 : reply.result === "not_found" ? 404 : 409 });
  });
}
