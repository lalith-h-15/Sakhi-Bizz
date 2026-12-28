import { redirect } from "next/navigation";
import { Today } from "@/components/today";
import { missingSettings } from "@/lib/env";
import { recentEntries, todaySummary } from "@/lib/ledger";
import { currentUserId } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  if (missingSettings().length > 0 || !(await currentUserId())) redirect("/sign-in");
  const failed = (error: unknown) => {
    console.error("Today failed", { name: error instanceof Error ? error.name : "unknown" });
    return null;
  };
  const [summary, entries] = await Promise.all([todaySummary().catch(failed), recentEntries().catch(failed)]);
  return <Today summary={summary} entries={entries} />;
}
