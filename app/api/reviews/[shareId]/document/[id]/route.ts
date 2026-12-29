import { documentResponse, fail, guarded } from "@/lib/api";
import { isId } from "@/lib/filters";
import { reviewDocument } from "@/lib/records";

export async function GET(_request: Request, { params }: { params: Promise<{ shareId: string; id: string }> }) {
  return guarded("review-document", 60, async () => {
    const { shareId, id } = await params;
    const found = isId(shareId) && isId(id) ? await reviewDocument(shareId, id) : null;
    return found ? documentResponse(found) : fail("not_found", 404);
  });
}
