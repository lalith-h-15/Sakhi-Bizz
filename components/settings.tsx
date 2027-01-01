"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { signOut } from "@/app/sign-in/actions";
import type { Profile } from "@/lib/book";
import { sendDemoSeed, sendReset } from "@/lib/turn-client";
import type { WordKey } from "@/lib/words";
import { useLanguage } from "./language";
import { ProfileForm } from "./profile-form";
import { Shell } from "./shell";
import { useVisitor } from "./visitor";

export function Settings({ profile }: { profile: Profile | null }) {
  const { say, t } = useLanguage();
  const router = useRouter();
  const visitor = useVisitor();
  const [note, setNote] = useState<WordKey | null>(null);
  const [asking, setAsking] = useState<"clear" | "seed" | null>(null);
  const [clearing, setClearing] = useState(false);

  async function clear() {
    if (clearing) return;
    setClearing(true);
    const ok = await sendReset();
    setClearing(false);
    setAsking(null);
    setNote(ok ? "clearDone" : "saveFailed");
    if (ok) router.refresh();
  }

  async function seed() {
    if (clearing) return;
    setClearing(true);
    const ok = await sendDemoSeed();
    setClearing(false);
    setAsking(null);
    setNote(ok ? "demoLoaded" : "saveFailed");
    if (ok) router.refresh();
  }

  return (
    <Shell page="settings" title={say("settings")}>
      {note && (
        <p className={note === "saveFailed" ? "notice" : "card"} role={note === "saveFailed" ? "alert" : "status"}>
          {say(note)}
        </p>
      )}
      {profile ? (
        <section className="card" data-tour="profile">
          <ProfileForm key={note} profile={note === "clearDone" ? null : profile} label="save" onSaved={() => setNote("profileSaved")} />
        </section>
      ) : (
        <p className="notice" role="alert">
          {say("loadFailed")}
        </p>
      )}
      <Link className="button" href="/check" prefetch={false}>
        {say("checkMic")}
      </Link>
      <p className="small">{say("whoReads")}</p>
      {visitor ? (
        <Link className="button" href="/sign-in" prefetch={false}>{say("vs_own")}</Link>
      ) : (
        <form action={signOut} className="stack">
          <button>{say("signOut")}</button>
        </form>
      )}
      {/* Only for accounts the owner of the database has named as demo accounts. */}
      {profile?.canClear && (
        <section className="card stack">
          <h2>{say("demoTitle")}</h2>
          {asking === "seed" ? (
            <>
              <p>{say("demoResetWarning")}</p>
              <div className="pair">
                <button className="primary" disabled={clearing} onClick={seed}>
                  {clearing ? t.working : say("demoReset")}
                </button>
                <button disabled={clearing} onClick={() => setAsking(null)}>
                  {t.keepIt}
                </button>
              </div>
            </>
          ) : (
            <button className="primary" disabled={clearing} onClick={() => setAsking("seed")}>
              {say(profile.hasEntries ? "demoReset" : "demoLoad")}
            </button>
          )}
          {asking === "clear" ? (
            <>
              <p>{say("clearWarning")}</p>
              <div className="pair">
                <button className="danger" disabled={clearing} onClick={clear}>
                  {clearing ? t.working : say("clearYes")}
                </button>
                <button disabled={clearing} onClick={() => setAsking(null)}>
                  {t.keepIt}
                </button>
              </div>
            </>
          ) : (
            <button disabled={clearing} onClick={() => setAsking("clear")}>{say("clearTitle")}</button>
          )}
        </section>
      )}
    </Shell>
  );
}
