import { chosenLanguage, fail, file, guarded, publicAddress } from "@/lib/api";
import { isId } from "@/lib/filters";
import { signedPassportPdf } from "@/lib/files/passport";
import { passportNumber } from "@/lib/passport-doc";
import { passportFile, readPayload } from "@/lib/passport-sign";
import { myPassports } from "@/lib/records";

/** The signed document again, as the PDF for people or as the JSON for programs. Only for its owner. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return guarded("passport-file", 30, async () => {
    const { id } = await params;
    const stored = isId(id) ? (await myPassports()).find((one) => one.id === id) : undefined;
    const payload = readPayload(stored?.payload ?? null);
    if (!stored || !payload) return fail("not_found", 404);
    const json = passportFile(stored.payload, stored.signature, stored.keyId);
    const name = `sakhibiz-passport-${passportNumber(id)}`;
    if (new URL(request.url).searchParams.get("as") === "json") return file(json, "json", name);
    return file(await signedPassportPdf(payload, stored.signature, json, `${await publicAddress()}/verify/${id}`, await chosenLanguage()), "pdf", name);
  }, { visitorMayRead: true });
}
