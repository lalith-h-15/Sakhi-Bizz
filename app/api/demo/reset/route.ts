import { resetDemo } from "@/lib/ledger";
import { currentUserId } from "@/lib/supabase/server";

export async function POST() {
  try {
    if (!(await currentUserId())) return Response.json({ error: "signed_out" }, { status: 401 });
    await resetDemo();
    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (code === "42501" || message.includes("not a demo user")) {
      return Response.json({ error: "not_demo" }, { status: 403 });
    }
    console.error("Reset failed", { name: error instanceof Error ? error.name : "unknown" });
    return Response.json({ error: "setup" }, { status: 500 });
  }
}
