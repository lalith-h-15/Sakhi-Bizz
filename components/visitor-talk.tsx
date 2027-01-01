"use client";

import Link from "next/link";
import { Icon } from "./icons";
import { useLanguage } from "./language";
import { Shell } from "./shell";

/** The Talk screen for a visitor: how it works, without recording, AI calls or saving. */
export function VisitorTalk() {
  const { say } = useLanguage();
  return (
    <Shell page="talk" title={say("vs_talkTitle")}>
      <div className="card stack" data-tour="talk">
        <span className="mic" aria-hidden="true">
          <Icon name="mic" />
        </span>
        <p>{say("vs_talkSay")}</p>
        <p className="transcript">{say("vs_talkExample")}</p>
      </div>
      <p>{say("vs_talkThen")}</p>
      <ul className="events">
        <li className="card event" data-kind="order">{say("vs_talkOrder")}</li>
        <li className="card event">{say("vs_talkAdvance")}</li>
        <li className="card event" data-kind="expense">{say("vs_talkSpent")}</li>
      </ul>
      <Link className="button" href="/history" prefetch={false}>{say("navOrders")}</Link>
    </Shell>
  );
}
