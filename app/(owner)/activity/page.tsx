import { Activity } from "@/components/activity";
import { mustBeSignedIn, orNull, readQuery, type Query } from "@/lib/page";
import { auditTrail } from "@/lib/records";

export const dynamic = "force-dynamic";

export default async function ActivityPage({ searchParams }: { searchParams: Query }) {
  await mustBeSignedIn();
  const { before } = await readQuery(searchParams);
  return <Activity lines={await orNull("the activity", auditTrail(/^\d{1,15}$/.test(before ?? "") ? Number(before) : null))} />;
}
