import { z } from "zod";
import { fail, guarded, readJson } from "@/lib/api";
import { myProfile, passport } from "@/lib/book";
import { addDays, indiaToday, isDay } from "@/lib/dates";
import { PURPOSES, SECTIONS } from "@/lib/passport-doc";
import { canSign, makePayload, signPayload } from "@/lib/passport-sign";
import { analytics, revokePassport, storePassport } from "@/lib/records";

const schema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("make"), purpose: z.enum(PURPOSES), sections: z.array(z.enum(SECTIONS)).min(1).max(SECTIONS.length), from: z.string().refine(isDay), to: z.string().refine(isDay),
    days: z.union([z.literal(30), z.literal(90), z.literal(180)]), agreed: z.literal(true),
  }),
  z.strictObject({ action: z.literal("end"), id: z.uuid() }),
]);

/** Makes a signed passport from her confirmed records. Every figure is read from the database here, never from the browser. */
export async function POST(request: Request) {
  return guarded("passports", 10, async () => {
    const wish = schema.safeParse(await readJson(request)).data;
    if (!wish) return fail("bad_input", 400);
    if (wish.action === "end") {
      const reply = await revokePassport(wish.id);
      return Response.json(reply, { status: reply.result === "ended" ? 200 : 404 });
    }
    const today = indiaToday();
    if (wish.from > wish.to || wish.to > today || wish.from < addDays(today, -3660)) return fail("bad_input", 400);
    if (!canSign()) return fail("no_key", 503);
    const [summary, figures, profile] = await Promise.all([passport(wish.from, wish.to), analytics(wish.from, wish.to), myProfile()]);
    if (summary.report.entryCount === 0) return fail("empty", 409);
    if (summary.reviews.personal > 0) return fail("flagged", 409);
    const id = crypto.randomUUID();
    const expiresOn = addDays(today, wish.days);
    const payload = makePayload({ id, passport: summary, analytics: figures, profile, purpose: wish.purpose, sections: wish.sections, expiresOn });
    const { text, signature, keyId } = signPayload(payload);
    const reply = await storePassport({ id, payload: text, signature, keyId, purpose: wish.purpose, from: wish.from, to: wish.to, expiresOn });
    return reply.result === "stored" ? Response.json({ id }) : fail(reply.result, 409);
  });
}
