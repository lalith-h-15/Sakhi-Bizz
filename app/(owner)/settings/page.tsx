import { Settings } from "@/components/settings";
import { myProfile } from "@/lib/book";
import { mustBeSignedIn, orNull } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await mustBeSignedIn();
  return <Settings profile={await orNull("the profile", myProfile())} />;
}
