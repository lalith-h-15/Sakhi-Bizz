import { Customers } from "@/components/customers";
import { customerList } from "@/lib/book";
import { mustBeSignedIn, orNull, readQuery, type Query } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function CustomersPage({ searchParams }: { searchParams: Query }) {
  await mustBeSignedIn();
  const { q, skip } = await readQuery(searchParams);
  const offset = /^\d{1,6}$/.test(skip ?? "") ? Number(skip) : 0;
  return <Customers search={q ?? ""} offset={offset} list={await orNull("customers", customerList(q, offset))} />;
}
