import { Reports } from "@/components/reports";
import { earlierRange } from "@/lib/analysis";
import { businessReport } from "@/lib/book";
import { indiaToday, shiftRange } from "@/lib/dates";
import { readRange } from "@/lib/filters";
import { sampleDays } from "@/lib/sample-days";
import { mustBeSignedIn, orNull, readQuery, type Query } from "@/lib/page";
import { analytics } from "@/lib/records";

export const dynamic = "force-dynamic";

export default async function ReportsPage({ searchParams }: { searchParams: Query }) {
  await mustBeSignedIn();
  const today = indiaToday();
  const range = readRange(await sampleDays(await readQuery(searchParams), today), "thisMonth", today);
  const compared = earlierRange(range);
  const [report, figures, before, reportBefore] = await Promise.all([
    orNull("the report", businessReport(range.from, range.to)), orNull("the analysis", analytics(range.from, range.to)),
    orNull("the earlier analysis", analytics(compared.from, compared.to)), orNull("the earlier report", businessReport(compared.from, compared.to)),
  ]);
  return (
    <Reports
      today={today} range={range} earlier={shiftRange(range, -1, today)} later={shiftRange(range, 1, today)} report={report} figures={figures}
      compared={before && reportBefore && { range: compared, figures: before, report: reportBefore }}
    />
  );
}
