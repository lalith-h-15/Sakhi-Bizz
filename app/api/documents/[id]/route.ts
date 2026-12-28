import { fail, guarded } from "@/lib/api";
import { documentFile } from "@/lib/book";
import { isId } from "@/lib/filters";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return guarded("document-file", 60, async () => {
    const { id } = await params;
    const found = isId(id) ? await documentFile(id) : null;
    if (!found) return fail("not_found", 404);
    return new Response(new Uint8Array(Buffer.from(found.base64, "base64")), {
      headers: {
        "Content-Type": found.type,
        // Saved, never opened inside the app, because the app did not make this file.
        "Content-Disposition": `attachment; filename="sakhibiz-document.${found.type.split("/")[1]!.replace("jpeg", "jpg")}"`,
        "Cache-Control": "private, no-store",
      },
    });
  });
}
