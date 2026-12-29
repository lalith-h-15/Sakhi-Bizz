import { notFound } from "next/navigation";
import { ReviewList } from "@/components/reviewer";
import { isId } from "@/lib/filters";
import { reviewShare } from "@/lib/records";
import { mustBeReviewer } from "@/lib/reviewer-page";

export const dynamic = "force-dynamic";

export default async function ReviewSharePage({ params }: { params: Promise<{ shareId: string }> }) {
  const reviewer = await mustBeReviewer();
  const { shareId } = await params;
  const share = isId(shareId) ? await reviewShare(shareId) : null;
  if (!share) notFound();
  return <ReviewList reviewer={reviewer} share={share} />;
}
