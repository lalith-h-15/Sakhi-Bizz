import { ReviewQueue } from "@/components/reviewer";
import { orNull } from "@/lib/page";
import { reviewQueue } from "@/lib/records";
import { mustBeReviewer } from "@/lib/reviewer-page";

export const dynamic = "force-dynamic";

export default async function ReviewPage() {
  const reviewer = await mustBeReviewer();
  return <ReviewQueue reviewer={reviewer} queue={await orNull("the queue", reviewQueue())} />;
}
