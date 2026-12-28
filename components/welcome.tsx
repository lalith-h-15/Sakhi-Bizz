"use client";

import { useRouter } from "next/navigation";
import { useLanguage } from "./language";
import { ProfileForm } from "./profile-form";
import { Languages } from "./shell";

/** Only on the first visit: her language, and her name if she wants it on receipts. */
export function Welcome() {
  const { say } = useLanguage();
  const router = useRouter();
  return (
    <main className="screen centred welcome">
      <p className="brand-large">SakhiBiz</p>
      <h1>{say("welcome")}</h1>
      <p>{say("welcomeText")}</p>
      <h2>{say("chooseLanguage")}</h2>
      <Languages />
      <ProfileForm profile={null} label="begin" onSaved={() => router.refresh()} />
      <p className="small">{say("whoReads")}</p>
    </main>
  );
}
