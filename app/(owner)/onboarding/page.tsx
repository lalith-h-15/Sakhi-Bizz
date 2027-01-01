import { redirect } from "next/navigation";
import { Onboarding } from "@/components/onboarding";
import { myProfile } from "@/lib/book";
import { mustBeSignedIn, orNull } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  await mustBeSignedIn();
  const profile = await orNull("profile", myProfile());
  if (profile?.onboardingCompleted) {
    redirect("/today");
  }
  return <Onboarding profile={profile} />;
}
