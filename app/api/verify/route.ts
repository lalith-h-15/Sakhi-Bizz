import { fail, openToAll, readJson } from "@/lib/api";
import { judgeDocument } from "@/lib/passport-sign";
import { passportCheck } from "@/lib/records";

/** Checks a passport file someone was given. Nobody needs to be signed in, and nothing is kept. */
export async function POST(request: Request) {
  return openToAll("verify", async () => {
    const document = await readJson(request, 150_000);
    if (!document) return fail("bad_input", 400);
    return Response.json(await judgeDocument(document, passportCheck), { headers: { "Cache-Control": "no-store" } });
  });
}
