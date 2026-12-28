"use client";

import Link from "next/link";
import { useState } from "react";
import { signOut } from "@/app/sign-in/actions";
import type { Profile } from "@/lib/book";
import { sendReset } from "@/lib/turn-client";
import type { WordKey } from "@/lib/words";
import { useLanguage } from "./language";
import { ProfileForm } from "./profile-form";
import { Shell } from "./shell";

export function Settings({ profile }: { profile: Profile | null }) {
  const { say, t } = useLanguage();
  const [note, setNote] = useState<WordKey | null>(null);
  const [asking, setAsking] = useState(false);
  const [clearing, setClearing] = useState(false);

  async function clear() {
    if (clearing) return;
    setClearing(true);
    const ok = await sendReset();
    setClearing(false);
    setAsking(false);
    setNote(ok ? "clearDone" : "saveFailed");
  }

  return (
    <Shell page="settings" title={say("settings")}>
      {note && (
        <p className={note === "saveFailed" ? "notice" : "card"} role={note === "saveFailed" ? "alert" : "status"}>
          {say(note)}
        </p>
      )}
      {profile ? (
        <section className="card">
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
      <form action={signOut} className="stack">
        <button>{say("signOut")}</button>
      </form>
      {/* Only for accounts the owner of the database has named as demo accounts. */}
      {profile?.canClear &&
        (asking ? (
          <section className="card">
            <p>{say("clearWarning")}</p>
            <div className="pair">
              <button className="danger" disabled={clearing} onClick={clear}>
                {clearing ? t.working : say("clearYes")}
              </button>
              <button disabled={clearing} onClick={() => setAsking(false)}>
                {t.keepIt}
              </button>
            </div>
          </section>
        ) : (
          <button onClick={() => setAsking(true)}>{say("clearTitle")}</button>
        ))}
    </Shell>
  );
}
