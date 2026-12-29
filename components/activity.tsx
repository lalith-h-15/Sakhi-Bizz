"use client";

import Link from "next/link";
import { showTime } from "@/lib/dates";
import type { Audit } from "@/lib/records";
import type { WordKey } from "@/lib/words";
import { useLanguage } from "./language";
import { Shell } from "./shell";

const WORDS: Record<string, WordKey> = {
  profile_saved: "ac_profile", item_added: "ac_itemAdded", item_changed: "ac_itemChanged", statement_imported: "ac_imported", statement_removed: "ac_removed", match_accepted: "h_matched",
  match_rejected: "h_rejected", match_undone: "h_undone", row_recorded: "h_recorded", row_decided: "h_decided", share_made: "ac_shared", share_ended: "ac_shareEnded", review_opened: "ac_opened",
  passport_made: "ac_passport", passport_ended: "ac_passportEnded",
};
const STATES: Record<string, WordKey> = { open: "st_open", later: "st_later", unknown: "st_unknown", business: "st_business", personal: "st_personal", household: "st_household", excluded: "st_excluded" };

/** Who did what, newest first. Nobody can change or delete these lines, not even she. */
export function Activity({ lines }: { lines: Audit | null }) {
  const { language, say } = useLanguage();
  return (
    <Shell page="activity" title={say("activity")}>
      <p>{say("activityIntro")}</p>
      <Link className="button" href="/history" prefetch={false}>{say("entryHistory")}</Link>
      {!lines && <p className="notice" role="alert">{say("loadFailed")}</p>}
      {lines?.length === 0 && <p>{say("nothingHere")}</p>}
      <ol className="owed">
        {lines?.map((line) => (
          <li key={line.id}>
            <span>
              {WORDS[line.action] ? say(WORDS[line.action]!) : line.action}
              {typeof line.detail.state === "string" && line.action === "row_decided" && STATES[line.detail.state] && `: ${say(STATES[line.detail.state]!)}`}
              {typeof line.detail.new === "number" && `: ${say("importedN", { n: line.detail.new })}`}
              <span className="small line">{line.mine ? say("byYou") : typeof line.detail.by === "string" ? line.detail.by : say("bySomeone")}, {showTime(line.at, language)}</span>
            </span>
          </li>
        ))}
      </ol>
      {lines?.length === 50 && <Link className="button" href={`/activity?before=${lines.at(-1)!.id}`} prefetch={false}>{say("older")}</Link>}
    </Shell>
  );
}
