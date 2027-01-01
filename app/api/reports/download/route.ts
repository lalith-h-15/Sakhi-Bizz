import { chosenLanguage, fail, file, guarded } from "@/lib/api";
import { businessReport, customerDetail, myProfile, passport } from "@/lib/book";
import { showDay } from "@/lib/dates";
import { allEntries, customerPdf, entriesCsv, entriesPdf, passportPdf, reportCsv, reportPdf } from "@/lib/files/make";
import { readFilter, readRange } from "@/lib/filters";
import { myRole } from "@/lib/records";
import { words } from "@/lib/words";

export const maxDuration = 60;
const MOST = { pdf: 500, csv: 5_000 };

/** Files of her own records: a report, the history as it is filtered, one customer's statement, or the passport. */
export async function GET(request: Request) {
  return guarded("download", 20, async () => {
    const query = Object.fromEntries([...new URL(request.url).searchParams].map(([key, value]) => [key, value.slice(0, 100)]));
    const type = query.as === "csv" ? "csv" : "pdf";
    const language = await chosenLanguage();
    const say = words(language);
    // Nobody can take a file of made-up records for a real one, also by its name.
    const made = async () => ((await myRole()).practice ? "SYNTHETIC-" : "");
    const filter = { ...readFilter(query), before: undefined };

    if (query.file === "report" || query.file === "passport") {
      const range = readRange(query, query.file === "report" ? "today" : "thisYear");
      if (range.bad) return fail("bad_input", 400);
      const name = `${await made()}sakhibiz-${query.file}-${range.from === range.to ? range.from : `${range.from}-to-${range.to}`}`;
      if (query.file === "passport") {
        const [summary, profile] = await Promise.all([passport(range.from, range.to), myProfile()]);
        return file(await passportPdf(summary, profile, language), "pdf", name);
      }
      const [report, profile] = await Promise.all([businessReport(range.from, range.to), myProfile()]);
      return type === "csv" ? file(reportCsv(report, language), "csv", name) : file(await reportPdf(report, profile, language), "pdf", name);
    }
    if (query.file !== "history" && query.file !== "customer") return fail("bad_input", 400);

    const customer = filter.customerId ? await customerDetail(filter.customerId) : null;
    if ((query.file === "customer" || filter.customerId) && !customer) return fail("not_found", 404);
    const [{ entries, cut }, profile] = await Promise.all([allEntries(filter, MOST[type]), myProfile()]);
    const name = `${await made()}sakhibiz-${query.file}`;
    if (type === "csv") return file(entriesCsv(entries, cut, language), "csv", name);
    if (query.file === "customer" && customer) return file(await customerPdf(customer, entries, cut, profile, language), "pdf", name);
    const lines = [
      filter.from || filter.to ? `${filter.from ? showDay(filter.from, language) : "…"} – ${filter.to ? showDay(filter.to, language) : "…"}` : null,
      customer && `${say("col_customer")}: ${customer.name}`,
    ].filter((line): line is string => !!line);
    return file(await entriesPdf(entries, cut, say("historyFile"), lines, profile, language), "pdf", name);
  }, { visitorMayRead: true });
}
