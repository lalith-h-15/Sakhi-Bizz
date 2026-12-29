import { Statements } from "@/components/statements";
import { mustBeSignedIn, orNull, readQuery, type Query } from "@/lib/page";
import { statementBook, VIEWS } from "@/lib/records";

export const dynamic = "force-dynamic";

export default async function StatementsPage({ searchParams }: { searchParams: Query }) {
  await mustBeSignedIn();
  const { view: asked, skip } = await readQuery(searchParams);
  const view = VIEWS.find((one) => one === asked) ?? "todo";
  const offset = /^\d{1,5}$/.test(skip ?? "") ? Number(skip) : 0;
  return <Statements view={view} offset={offset} book={await orNull("the statements", statementBook(view, offset))} />;
}
