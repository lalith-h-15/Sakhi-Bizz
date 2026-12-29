import { Today } from "@/components/today";
import { businessReport, myProfile } from "@/lib/book";
import { indiaToday } from "@/lib/dates";
import { recentEntries, todaySummary } from "@/lib/ledger";
import { mustBeSignedIn, orNull } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  await mustBeSignedIn();
  const today = indiaToday();
  const [summary, entries, report, profile] = await Promise.all([
    orNull("today", todaySummary()),
    orNull("recent entries", recentEntries()),
    orNull("today's report", businessReport(today, today)),
    orNull("profile", myProfile()),
  ]);
  return <Today summary={summary} entries={entries} spentPaise={report?.expensePaise ?? null} canDemoSeed={profile?.canClear ?? false} />;
}
