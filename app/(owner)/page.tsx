import { Talk } from "@/components/talk";
import { redirect } from "next/navigation";
import { VisitorTalk } from "@/components/visitor-talk";
import { openBatch } from "@/lib/batch-service";
import { batchContext, myProfile, needsOnboarding } from "@/lib/book";
import { viewOf } from "@/lib/converse";
import { indiaToday } from "@/lib/dates";
import { openConversation } from "@/lib/ledger";
import { mustBeSignedIn, orNull, readQuery, type Query } from "@/lib/page";
import { isVisitor } from "@/lib/public-demo";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Query }) {
  await mustBeSignedIn();
  // A visitor lands on the dashboard of the sample.
  if (await isVisitor()) {
    if ((await readQuery(searchParams)).talk) return <VisitorTalk />;
    redirect("/today");
  }
  // After a reload or an interruption, the open question, card or list is still there.
  const [waiting, context, profile] = await Promise.all([
    orNull("the conversation", openConversation().then(viewOf)),
    orNull("the list", batchContext()),
    orNull("the profile", myProfile()),
  ]);
  if (needsOnboarding(profile) && !waiting && !context?.batch) redirect("/onboarding");
  const batch = context && openBatch(context);
  return <Talk initial={batch ? null : waiting} initialBatch={batch} today={context?.today ?? indiaToday()} isNew={profile?.hasEntries === false} way={profile?.entryPreference ?? "voice"} />;
}
