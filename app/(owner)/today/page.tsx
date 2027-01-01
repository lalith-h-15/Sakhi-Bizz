import { Today } from "@/components/today";
import { businessReport, myProfile } from "@/lib/book";
import { indiaToday } from "@/lib/dates";
import { recentEntries, todaySummary } from "@/lib/ledger";
import { mustBeSignedIn, orNull } from "@/lib/page";
import { statementBook } from "@/lib/records";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  await mustBeSignedIn();
  const today = indiaToday();
  const [summary, entries, report, profile, todo] = await Promise.all([
    orNull("today", todaySummary()),
    orNull("recent entries", recentEntries()),
    orNull("today's report", businessReport(today, today)),
    orNull("profile", myProfile()),
    orNull("undecided statements", statementBook("todo")),
  ]);
  const incomingTodo = todo ? todo.rows.filter((row) => row.direction === "in") : [];
  const undecided = incomingTodo.length > 0
    ? { count: incomingTodo.length, amountPaise: incomingTodo.reduce((sum, row) => sum + row.amountPaise, 0) }
    : undefined;
  const needsOnboarding = !!profile && !profile.onboardingCompleted && !profile.hasEntries;
  return (
    <Today
      summary={summary}
      entries={entries}
      spentPaise={report?.expensePaise ?? null}
      canDemoSeed={profile?.canClear ?? false}
      undecided={undecided}
      needsOnboarding={needsOnboarding}
      businessName={profile?.businessName ?? null}
    />
  );
}
