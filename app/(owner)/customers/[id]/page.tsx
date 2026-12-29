import { notFound } from "next/navigation";
import { Customer } from "@/components/customer";
import { batchContext, customerDetail, entryHistory } from "@/lib/book";
import { isId } from "@/lib/filters";
import { mustBeSignedIn, orNull } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  await mustBeSignedIn();
  const { id } = await params;
  if (!isId(id)) notFound();
  const [customer, history, context] = await Promise.all([customerDetail(id), orNull("her entries", entryHistory({ customerId: id })), batchContext()]);
  if (!customer) notFound();
  return <Customer customer={customer} history={history} batch={context.batch && { id: context.batch.id, version: context.batch.version }} />;
}
