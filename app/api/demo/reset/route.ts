import { resetDemo } from "@/lib/ledger";
import { currentUserId } from "@/lib/supabase/server";

export async function POST() {
  try {
    if (!(await currentUserId())) return Response.json({ error: "signed_out" }, { status: 401 });
    await resetDemo();
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Reset failed", { name: error instanceof Error ? error.name : "unknown" });
    return Response.json({ error: "setup" }, { status: 500 });
  }
}
