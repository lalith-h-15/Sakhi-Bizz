import { SharePage } from "@/components/share";
import { entryHistory } from "@/lib/book";
import { mustBeSignedIn, orNull } from "@/lib/page";
import { myShares } from "@/lib/records";

export const dynamic = "force-dynamic";

export default async function ShareWithReviewerPage() {
  await mustBeSignedIn();
  const [shares, history] = await Promise.all([orNull("the shares", myShares()), orNull("the entries", entryHistory({ status: "confirmed", limit: 100 }))]);
  return <SharePage shares={shares} entries={history && history.entries.filter(({ kind }) => kind !== "customer")} />;
}
