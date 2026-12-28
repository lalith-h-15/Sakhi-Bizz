import { Reports } from "@/components/reports";
import { businessReport } from "@/lib/book";
import { indiaToday, shiftRange } from "@/lib/dates";
import { readRange } from "@/lib/filters";
import { mustBeSignedIn, orNull, readQuery, type Query } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function ReportsPage({ searchParams }: { searchParams: Query }) {
  await mustBeSignedIn();
  const today = indiaToday();
  const range = readRange(await readQuery(searchParams), "today", today);
  const report = await orNull("the report", businessReport(range.from, range.to));
  return <Reports today={today} range={range} earlier={shiftRange(range, -1, today)} later={shiftRange(range, 1, today)} report={report} />;
}
