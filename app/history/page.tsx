import { History } from "@/components/history";
import { customerDetail, entryHistory } from "@/lib/book";
import { readFilter } from "@/lib/filters";
import { mustBeSignedIn, orNull, readQuery, type Query } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function HistoryPage({ searchParams }: { searchParams: Query }) {
  await mustBeSignedIn();
  const query = await readQuery(searchParams);
  const filter = readFilter(query);
  const [page, customer] = await Promise.all([orNull("history", entryHistory(filter)), filter.customerId ? orNull("customer", customerDetail(filter.customerId)) : null]);
  const { from = "", to = "", kind = "", q = "" } = query;
  return <History key={JSON.stringify(query)} page={page} filter={{ from, to, kind, q }} customer={customer && { id: customer.id, name: customer.name }} later={!!filter.before} />;
}
