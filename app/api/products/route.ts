import { z } from "zod";
import { fail, guarded, readJson } from "@/lib/api";
import { UNITS } from "@/lib/catalogue";
import { isDay } from "@/lib/dates";
import { MAX_PAISE } from "@/lib/money";
import { saveItem } from "@/lib/records";
import { removePrivateNumbers } from "@/lib/redact";

const text = (most: number) => z.string().trim().max(most).transform((value) => removePrivateNumbers(value) || null).nullable();
const schema = z.strictObject({
  id: z.uuid().nullable(),
  name: z.string().trim().min(1).max(80).transform((value) => removePrivateNumbers(value)),
  otherNames: text(200), kind: z.enum(["product", "service"]), unit: z.enum(UNITS), category: text(40), active: z.boolean(),
  pricePaise: z.number().int().min(1).max(MAX_PAISE).nullable(), from: z.string().refine(isDay),
});

/** Adds or changes one line of her price list. A new price is added beside the old ones, never over them. */
export async function POST(request: Request) {
  return guarded("products", 60, async () => {
    const parsed = schema.safeParse(await readJson(request));
    if (!parsed.success) return fail("bad_input", 400);
    const { id, ...item } = parsed.data;
    const reply = await saveItem(id, item);
    return Response.json(reply, { status: reply.result === "saved" ? 200 : reply.result === "not_found" ? 404 : 409 });
  });
}
