import { Talk } from "@/components/talk";
import { Welcome } from "@/components/welcome";
import { openBatch } from "@/lib/batch-service";
import { batchContext, myProfile } from "@/lib/book";
import { viewOf } from "@/lib/converse";
import { indiaToday } from "@/lib/dates";
import { openConversation } from "@/lib/ledger";
import { mustBeSignedIn, orNull } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function Home() {
  await mustBeSignedIn();
  // After a reload or an interruption, the open question, card or list is still there.
  const [waiting, context, profile] = await Promise.all([
    orNull("the conversation", openConversation().then(viewOf)),
    orNull("the list", batchContext()),
    orNull("the profile", myProfile()),
  ]);
  if (profile && !profile.language && !profile.hasEntries && !waiting && !context?.batch) return <Welcome />;
  const batch = context && openBatch(context);
  return <Talk initial={batch ? null : waiting} initialBatch={batch} today={context?.today ?? indiaToday()} isNew={profile?.hasEntries === false} way={profile?.entryPreference ?? "voice"} />;
}
