import { notFound } from "next/navigation";
import { StatementRowPage } from "@/components/statement-row";
import { isId } from "@/lib/filters";
import { suggest } from "@/lib/matching";
import { mustBeSignedIn } from "@/lib/page";
import { matchContext } from "@/lib/records";

export const dynamic = "force-dynamic";

export default async function OneRowPage({ params }: { params: Promise<{ id: string }> }) {
  await mustBeSignedIn();
  const { id } = await params;
  const context = isId(id) ? await matchContext(id) : null;
  if (!context) notFound();
  const { row, customers, orders, catalogue, history } = context;
  return <StatementRowPage key={row.id} row={row} candidates={row.entry ? [] : suggest(row, context)} customers={customers} orders={orders} catalogue={catalogue} history={history} />;
}
