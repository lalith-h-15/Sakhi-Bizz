import { resetAndSeedJudgeDemo } from "@/lib/demo-seed";
import { currentUserId } from "@/lib/supabase/server";

function isForbidden(error: unknown): boolean {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  const message = error instanceof Error ? error.message : "";
  return code === "42501" || message.includes("(42501)") || message.includes("not a demo user");
}

/**
 * Resets and populates the single isolated SakhiBiz Judge Demo workspace.
 * Strictly guarded inside PostgreSQL: only users listed in `private.demo_users` can succeed;
 * any real entrepreneur account receives 403 and zero rows are touched.
 */
export async function POST() {
  try {
    if (!(await currentUserId())) return Response.json({ error: "signed_out" }, { status: 401 });
    const result = await resetAndSeedJudgeDemo();
    return Response.json(result);
  } catch (error) {
    if (isForbidden(error)) {
      return Response.json({ error: "not_demo" }, { status: 403 });
    }
    console.error("Demo seed failed", { name: error instanceof Error ? error.name : "unknown" });
    return Response.json({ error: "setup" }, { status: 500 });
  }
}
