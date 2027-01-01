import { documentResponse, fail, guarded } from "@/lib/api";
import { documentFile } from "@/lib/book";
import { isId } from "@/lib/filters";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return guarded("document-file", 60, async () => {
    const { id } = await params;
    const found = isId(id) ? await documentFile(id) : null;
    return found ? documentResponse(found) : fail("not_found", 404);
  }, { visitorMayRead: true });
}
