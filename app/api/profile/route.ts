import { z } from "zod";
import { fail, guarded, readJson } from "@/lib/api";
import { BUSINESS_TYPES, ENTRY_WAYS } from "@/lib/catalogue";
import { LANGUAGES } from "@/lib/languages";
import { catalogue, saveBusiness } from "@/lib/records";
import { removePrivateNumbers } from "@/lib/redact";

const name = z.string().trim().max(80).transform((value) => removePrivateNumbers(value));
const schema = z.strictObject({
  ownerName: name, businessName: name, language: z.enum(LANGUAGES), businessType: z.enum(BUSINESS_TYPES).nullable(), homeBased: z.boolean().nullable(),
  entryPreference: z.enum(ENTRY_WAYS), practice: z.boolean(), onboardingCompleted: z.boolean().optional(),
  // Her own phone number or address for customers is kept as she wrote it. It is not sent to any AI.
  place: z.string().trim().max(80).optional(), contact: z.string().trim().max(80).optional(),
});

export async function POST(request: Request) {
  return guarded("profile", 30, async () => {
    const parsed = schema.safeParse(await readJson(request));
    if (!parsed.success) return fail("bad_input", 400);
    // Setup is only finished once there is something on the price list.
    if (parsed.data.onboardingCompleted && !(await catalogue()).some(({ active }) => active)) return fail("no_items", 409);
    await saveBusiness(parsed.data);
    return Response.json({ ok: true });
  });
}
