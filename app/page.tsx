import { redirect } from "next/navigation";
import { Talk } from "@/components/talk";
import { viewOf } from "@/lib/converse";
import { missingSettings } from "@/lib/env";
import { openConversation } from "@/lib/ledger";
import { currentUserId } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (missingSettings().length > 0 || !(await currentUserId())) redirect("/sign-in");
  // After a reload or an interruption, the open question or card is still there.
  const waiting = await openConversation().then(viewOf, (error: unknown) => {
    console.error("Could not read the conversation", { name: error instanceof Error ? error.name : "unknown" });
    return null;
  });
  return <Talk initial={waiting} />;
}
