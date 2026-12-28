import { z } from "zod";
import { fail, guarded, readJson } from "@/lib/api";
import { updateCustomer } from "@/lib/book";
import { isId } from "@/lib/filters";
import { removePrivateNumbers } from "@/lib/redact";

const text = z.string().trim().max(80).transform((value) => removePrivateNumbers(value));
const schema = z.strictObject({ name: text.pipe(z.string().min(1)), note: text });

/** Corrects a customer's name or note. The old name stays known, so it still finds her. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return guarded("customer", 30, async () => {
    const { id } = await params;
    const parsed = schema.safeParse(await readJson(request));
    if (!isId(id) || !parsed.success) return fail("bad_input", 400);
    const { result } = await updateCustomer(id, parsed.data.name, parsed.data.note || null);
    return result === "saved" ? Response.json({ ok: true }) : fail(result, result === "not_found" ? 404 : 400);
  });
}
