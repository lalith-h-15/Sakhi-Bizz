"use client";

import { useState } from "react";
import type { Profile } from "@/lib/book";
import { BUSINESS_TYPES, ENTRY_WAYS } from "@/lib/catalogue";
import { post } from "@/lib/turn-client";
import type { WordKey } from "@/lib/words";
import { useLanguage } from "./language";

/** Who she is and how she likes to write things down. Only the way of writing has to be chosen, and it has a default. */
export function ProfileForm({ profile, label, onSaved }: { profile: Profile | null; label: WordKey; onSaved: () => void }) {
  const { language, say, t } = useLanguage();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const [way, setWay] = useState(profile?.entryPreference ?? "voice");
  return (
    <form
      className="stack form"
      onSubmit={async (submitted) => {
        submitted.preventDefault();
        const form = new FormData(submitted.currentTarget);
        setState("busy");
        const reply = await post("/api/profile", {
          ownerName: String(form.get("ownerName")), businessName: String(form.get("businessName")), language, businessType: form.get("businessType") || null,
          homeBased: form.get("homeBased") === "on", entryPreference: way, practice: profile?.practice === true || form.get("practice") === "on",
          place: String(form.get("place")), contact: String(form.get("contact")),
        });
        setState(reply?.ok ? "idle" : "failed");
        if (reply?.ok) onSaved();
      }}
    >
      <label htmlFor="owner-name">{say("ownerName")}</label>
      <input id="owner-name" name="ownerName" maxLength={80} autoComplete="name" defaultValue={profile?.ownerName ?? ""} />
      <label htmlFor="business-name">{say("businessName")}</label>
      <input id="business-name" name="businessName" maxLength={80} autoComplete="organization" defaultValue={profile?.businessName ?? ""} />
      <p className="small">{say("onReceipts")}</p>
      <label htmlFor="business-type">{say("businessType")}</label>
      <select id="business-type" name="businessType" defaultValue={profile?.businessType ?? ""}>
        <option value="">{say("chooseOne")}</option>
        {BUSINESS_TYPES.map((one) => (
          <option key={one} value={one}>
            {say(`type_${one}`)}
          </option>
        ))}
      </select>
      <label htmlFor="business-place">{say("ob_place")}</label>
      <input id="business-place" name="place" maxLength={80} defaultValue={profile?.place ?? ""} />
      <label htmlFor="business-contact">{say("ob_contact")}</label>
      <input id="business-contact" name="contact" type="tel" maxLength={80} autoComplete="tel" defaultValue={profile?.contact ?? ""} />
      <label className="agree">
        <input type="checkbox" name="homeBased" defaultChecked={profile?.homeBased ?? false} />
        {say("homeBasedAsk")}
      </label>
      <fieldset className="ways">
        <legend>{say("howToWrite")}</legend>
        {ENTRY_WAYS.map((one) => (
          <button key={one} type="button" className="choice" aria-pressed={way === one} onClick={() => setWay(one)}>
            {say(`way_${one}`)}
            <span className="small line">{say(`wayHelp_${one}`)}</span>
          </button>
        ))}
      </fieldset>
      {!profile?.practice && (
        <label className="agree">
          <input type="checkbox" name="practice" />
          <span>
            {say("practiceAsk")}
            <span className="small line">{say("practiceHelp")}</span>
          </span>
        </label>
      )}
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
