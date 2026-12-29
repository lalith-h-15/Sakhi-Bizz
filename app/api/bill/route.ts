import { z } from "zod";
import { fail, guarded, readJson } from "@/lib/api";
import { addDays, indiaToday, isDay } from "@/lib/dates";
import { documentType, MAX_DOCUMENT_BYTES } from "@/lib/document-type";
import { env } from "@/lib/env";
import { CATEGORIES, METHODS } from "@/lib/events";
import { LANGUAGES } from "@/lib/languages";
import { MAX_PAISE } from "@/lib/money";
import { readBill } from "@/lib/receipt-reader";
import { recordExpense } from "@/lib/records";
import { removePrivateNumbers } from "@/lib/redact";

const file = z.base64();
const schema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("read"), file }),
  z.strictObject({
    action: z.literal("save"), file, id: z.uuid(), language: z.enum(LANGUAGES), amountPaise: z.number().int().min(1).max(MAX_PAISE), on: z.string().refine(isDay),
    item: z.string().trim().max(80).transform((value) => removePrivateNumbers(value) || null).nullable(), category: z.enum(CATEGORIES), method: z.enum(METHODS).nullable(),
  }),
]);

/** "read" sends the photo to Gemini and saves nothing. "save" keeps the expense she checked, together with the photo. */
export async function POST(request: Request) {
  return guarded("bill", 12, async () => {
    const wish = schema.safeParse(await readJson(request, Math.ceil(MAX_DOCUMENT_BYTES * 1.4) + 4_000)).data;
    if (!wish) return fail("bad_input", 400);
    const bytes = Buffer.from(wish.file, "base64");
    const type = documentType(bytes);
    if (!type || bytes.length > MAX_DOCUMENT_BYTES) return fail("bad_input", 400);
    const today = indiaToday();
    if (wish.action === "read") {
      const reply = await readBill({ base64: wish.file, type, today, apiKey: env("GEMINI_API_KEY"), baseUrl: process.env.GEMINI_BASE_URL });
      return reply.ok ? Response.json({ bill: reply.bill }) : fail(`ai_${reply.error}`, reply.error === "busy" ? 429 : 502);
    }
    if (wish.on > today || wish.on < addDays(today, -3650) || (wish.category === "other" && !wish.item)) return fail("bad_input", 400);
    const reply = await recordExpense(wish.id, wish.language, { kind: "expense", on: wish.on, amountPaise: wish.amountPaise, item: wish.item, category: wish.category, method: wish.method, aliases: [], restAsAdvance: false }, type, wish.file);
    return reply.result === "saved" ? Response.json(reply) : fail("refused", 409);
  });
}
