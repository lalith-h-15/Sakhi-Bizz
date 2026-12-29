import { MicCheck } from "@/components/mic-check";
import { mustBeSignedIn } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function MicCheckPage() {
  await mustBeSignedIn();
  return <MicCheck />;
}
