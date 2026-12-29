import { Bill } from "@/components/bill";
import { indiaToday } from "@/lib/dates";
import { mustBeSignedIn } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function BillPage() {
  await mustBeSignedIn();
  return <Bill today={indiaToday()} />;
}
