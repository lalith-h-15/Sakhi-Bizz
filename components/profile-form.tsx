"use client";

import { useState } from "react";
import type { Profile } from "@/lib/book";
import { post } from "@/lib/turn-client";
import type { WordKey } from "@/lib/words";
import { useLanguage } from "./language";

/** Her name for receipts and reports. Nothing else is asked, and both can stay empty. */
export function ProfileForm({ profile, label, onSaved }: { profile: Profile | null; label: WordKey; onSaved: () => void }) {
  const { language, say, t } = useLanguage();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  return (
    <form
      className="stack form"
      onSubmit={async (submitted) => {
        submitted.preventDefault();
        const form = new FormData(submitted.currentTarget);
        setState("busy");
        const reply = await post("/api/profile", { ownerName: String(form.get("ownerName")), businessName: String(form.get("businessName")), language });
        setState(reply?.ok ? "idle" : "failed");
        if (reply?.ok) onSaved();
      }}
    >
      <label htmlFor="owner-name">{say("ownerName")}</label>
      <input id="owner-name" name="ownerName" maxLength={80} autoComplete="name" defaultValue={profile?.ownerName ?? ""} />
      <label htmlFor="business-name">{say("businessName")}</label>
      <input id="business-name" name="businessName" maxLength={80} autoComplete="organization" defaultValue={profile?.businessName ?? ""} />
      <p className="small">{say("onReceipts")}</p>
      {state === "failed" && (
        <p className="notice" role="alert">
          {say("saveFailed")}
        </p>
      )}
      <button className="primary big" disabled={state === "busy"}>
        {state === "busy" ? t.working : say(label)}
      </button>
    </form>
  );
}
