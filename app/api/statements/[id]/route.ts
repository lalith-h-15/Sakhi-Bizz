import { fail, guarded } from "@/lib/api";
import { isId } from "@/lib/filters";
import { removeImport } from "@/lib/records";

/** Takes an imported file out again. Rows that became entries stay, as the proof of those entries. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return guarded("statement-remove", 20, async () => {
    const { id } = await params;
    const reply = isId(id) ? await removeImport(id) : null;
    return reply?.result === "removed" ? Response.json(reply) : fail("not_found", 404);
  });
}
