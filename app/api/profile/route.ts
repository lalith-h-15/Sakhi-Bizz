import { z } from "zod";
import { fail, guarded, readJson } from "@/lib/api";
import { saveProfile } from "@/lib/book";
import { LANGUAGES } from "@/lib/languages";
import { removePrivateNumbers } from "@/lib/redact";

const name = z.string().trim().max(80).transform((value) => removePrivateNumbers(value));
const schema = z.strictObject({ ownerName: name, businessName: name, language: z.enum(LANGUAGES) });

export async function POST(request: Request) {
  return guarded("profile", 30, async () => {
    const parsed = schema.safeParse(await readJson(request));
    if (!parsed.success) return fail("bad_input", 400);
    await saveProfile(parsed.data.ownerName, parsed.data.businessName, parsed.data.language);
    return Response.json({ ok: true });
  });
}
