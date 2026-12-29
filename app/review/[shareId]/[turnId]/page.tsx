import { notFound } from "next/navigation";
import { ReviewOne } from "@/components/reviewer";
import { isId } from "@/lib/filters";
import { reviewEntry, reviewShare } from "@/lib/records";
import { mustBeReviewer } from "@/lib/reviewer-page";

export const dynamic = "force-dynamic";

/** Opening this page is written down, and only then can the entry be attested. Links to it are therefore never loaded ahead. */
export default async function ReviewEntryPage({ params }: { params: Promise<{ shareId: string; turnId: string }> }) {
  const reviewer = await mustBeReviewer();
  const { shareId, turnId } = await params;
  if (!isId(shareId) || !isId(turnId)) notFound();
  const [entry, share] = await Promise.all([reviewEntry(shareId, turnId), reviewShare(shareId)]);
  if (!entry || !share) notFound();
  return <ReviewOne reviewer={reviewer} share={share} entry={entry} />;
}
