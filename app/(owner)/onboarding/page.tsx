import { redirect } from "next/navigation";
import { Onboarding } from "@/components/onboarding";
import { myProfile } from "@/lib/book";
import { catalogue } from "@/lib/records";
import { mustBeSignedIn, orNull } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  await mustBeSignedIn();
  const [profile, items] = await Promise.all([orNull("profile", myProfile()), orNull("the price list", catalogue())]);
  // Only an account that the database says is not set up. A database older than this says nothing.
  if (profile && profile.onboardingCompleted !== false) redirect("/today");
  return <Onboarding profile={profile} items={items ?? []} />;
}
