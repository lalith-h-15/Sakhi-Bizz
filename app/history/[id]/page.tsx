import { notFound } from "next/navigation";
import { EntryPage } from "@/components/entry-page";
import { entryDetail } from "@/lib/book";
import { isId } from "@/lib/filters";
import { mustBeSignedIn } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function OneEntryPage({ params }: { params: Promise<{ id: string }> }) {
  await mustBeSignedIn();
  const { id } = await params;
  const entry = isId(id) ? await entryDetail(id) : null;
  if (!entry) notFound();
  return <EntryPage entry={entry} />;
}
