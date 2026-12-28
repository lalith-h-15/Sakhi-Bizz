import { fail, guarded } from "@/lib/api";
import { addDocument } from "@/lib/book";
import { readBoundedBody } from "@/lib/bounded-body";
import { documentType, MAX_DOCUMENT_BYTES } from "@/lib/document-type";
import { isId } from "@/lib/filters";

/** Keeps a photo or PDF with an entry. It is marked as "document added", which says nothing about what is in it. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return guarded("document", 10, async () => {
    const { id } = await params;
    const body = await readBoundedBody(request, MAX_DOCUMENT_BYTES);
    if (!body) return fail("bad_input", 413);
    // The type comes from the file itself, never from its name or from what the browser says.
    const type = documentType(body);
    if (!isId(id) || !type) return fail("bad_input", 400);
    const { result } = await addDocument(id, type, Buffer.from(body).toString("base64"));
    return result === "added" ? Response.json({ ok: true }) : fail(result, result === "not_found" ? 404 : 409);
  });
}
