import { Customers } from "@/components/customers";
import { batchContext, customerList } from "@/lib/book";
import { indiaToday } from "@/lib/dates";
import { mustBeSignedIn, orNull, readQuery, type Query } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function CustomersPage({ searchParams }: { searchParams: Query }) {
  await mustBeSignedIn();
  const { q, skip } = await readQuery(searchParams);
  const offset = /^\d{1,6}$/.test(skip ?? "") ? Number(skip) : 0;
  const [list, context] = await Promise.all([
    orNull("customers", customerList(q, offset)),
    orNull("batch", batchContext()),
  ]);
  const batch = context?.batch ? { id: context.batch.id, version: context.batch.version } : null;
  return <Customers search={q ?? ""} offset={offset} list={list} today={indiaToday()} batch={batch} />;
}
