"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { indiaToday, showDay, showTime } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import { sendReversal } from "@/lib/turn-client";
import { REVERSAL_REASONS, type Entry, type ReversalReason } from "@/lib/turn-types";
import type { Say } from "@/lib/words";
import { useLanguage } from "./language";
import { useVisitor } from "./visitor";

type Notice = "reversed" | "advanceInUse" | "blocked" | "changed" | "unsure" | "signedOut" | "gone";

const whyNot = (entry: Entry | null): Notice | null => (entry?.advanceInUse ? "advanceInUse" : entry?.blocked ? "blocked" : null);

/** One line that says what this entry was. */
export function entryTitle(say: Say, entry: Entry): string {
  if (entry.kind === "expense") return [entry.category && say(`cat_${entry.category}`), entry.item].filter(Boolean).join(": ");
  if (entry.kind === "income") return entry.item ?? say("kind_income");
  return entry.item ?? "";
}

/** What she confirmed, newest first. A wrong entry can be taken back. It stays in the list, marked. */
export function Entries(props: { title: string; empty: string; entries: Entry[]; disabled?: boolean; onChanged: () => void }) {
  const { language, t, say } = useLanguage();
  const visitor = useVisitor();
  const [open, setOpen] = useState<Entry | null>(null);
  const [reason, setReason] = useState<ReversalReason | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  // A ref, because two fast taps can both arrive before React re-renders.
  const working = useRef(false);

  function look(entry: Entry | null) {
    setOpen(entry);
    setReason(null);
    setNotice(whyNot(entry));
  }

  async function takeBack(entry: Entry, why: ReversalReason) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    const reply = await sendReversal(entry, why);
    setBusy(false);
    working.current = false;
    if (reply === "unknown") return setNotice("unsure");
    if (reply === "signed_out") return setNotice("signedOut");
    if (reply.result === "stale" || reply.result === "advance_in_use" || reply.result === "blocked") {
      setOpen(reply.entry);
      return setNotice(whyNot(reply.entry) ?? "changed");
    }
    setOpen(null);
    setNotice(reply.result === "not_found" ? "gone" : "reversed");
    props.onChanged();
  }

  const message = notice && {
    reversed: t.reversedDone,
    advanceInUse: t.advanceInUse,
    blocked: open?.blocked && open.blocked !== "advance_in_use" ? say(`blocked_${open.blocked}`) : t.advanceInUse,
    changed: t.turnErrors.changed,
    unsure: t.reverseUnsure,
    signedOut: t.turnErrors.signed_out,
    gone: t.cardExpired,
  }[notice];

  return (
    <section className="stack">
      <h2>{props.title}</h2>
      {props.entries.length === 0 && <p>{props.empty}</p>}
      {!open && message && (
        <p className={notice === "reversed" ? "card" : "notice"} role={notice === "reversed" ? "status" : "alert"}>
          {message}
          {notice === "reversed" && (
            <Link className="button primary" href="/" prefetch={false}>
              {t.sayRightOne}
            </Link>
          )}
        </p>
      )}
      <ul className="owed entries">
        {props.entries.map((entry) => (
          <li key={entry.turnId}>
            <span>
              <span className="kind" data-kind={entry.kind}>
                {say(`kind_${entry.kind}`)}
              </span>
              {entry.customerName && <strong>{entry.customerName}</strong>}
              {entry.customerNote && <span className="small"> {entry.customerNote}</span>}
              {entry.customerName && <br />}
              {entryTitle(say, entry) || (entry.kind === "payment" ? t.advance : "")}
              <span className="small line">
                {entry.on === indiaToday(new Date(entry.savedAt)) ? showTime(entry.savedAt, language) : showDay(entry.on, language)}
                {" · "}
                <Link href={`/history/${entry.turnId}`} prefetch={false} aria-label={`${say("details")}: ${say(`kind_${entry.kind}`)}, ${entry.customerName ?? entryTitle(say, entry)}`}>
                  {say("details")}
                </Link>
              </span>
              {entry.reversed && <span className="small taken-back">{t.takenBack(t.reasons[entry.reversed.reason])}</span>}
            </span>
            <span className="owes">
              {entry.kind !== "customer" && (entry.reversed ? <s>{formatRupees(entry.amountPaise)}</s> : <strong>{formatRupees(entry.amountPaise)}</strong>)}
              {!visitor && !entry.reversed && entry.kind !== "customer" && (
                <button
                  aria-label={`${t.thisIsWrong}: ${entry.customerName ?? entryTitle(say, entry)}, ${formatRupees(entry.amountPaise)}`}
                  aria-expanded={open?.turnId === entry.turnId}
                  disabled={busy || props.disabled === true}
                  onClick={() => look(open?.turnId === entry.turnId ? null : entry)}
                >
                  {t.thisIsWrong}
                </button>
              )}
            </span>
            {open?.turnId === entry.turnId && (
              <section className="card take-back" aria-label={t.takeBackQuestion}>
                <h3>{t.takeBackQuestion}</h3>
                <p className="person">
                  {open.customerName ?? entryTitle(say, open)}
                  {open.customerNote && <span className="small">{open.customerNote}</span>}
                </p>
                <p className="amount">{formatRupees(open.amountPaise)}</p>
                {!whyNot(open) && (
                  <>
                    <dl className="facts">
                      {open.balanceBeforePaise !== null && open.balanceAfterPaise !== null && (
                        <>
                          <dt>{t.owesNow}</dt>
                          <dd>{formatRupees(open.balanceBeforePaise)}</dd>
                          <dt>{t.owesAfter}</dt>
                          <dd className="after">{formatRupees(open.balanceAfterPaise)}</dd>
                        </>
                      )}
                      {open.advanceBeforePaise !== open.advanceAfterPaise && (
                        <>
                          <dt>{t.advanceNow}</dt>
                          <dd>{formatRupees(open.advanceBeforePaise)}</dd>
                          <dt>{t.advanceAfter}</dt>
                          <dd className="after">{formatRupees(open.advanceAfterPaise)}</dd>
                        </>
                      )}
                    </dl>
                    <fieldset disabled={busy}>
                      <legend>{t.whatWasWrong}</legend>
                      {REVERSAL_REASONS.map((why) => (
                        <label key={why}>
                          <input type="radio" name="reason" checked={reason === why} onChange={() => setReason(why)} />
                          {t.reasons[why]}
                        </label>
                      ))}
                    </fieldset>
                  </>
                )}
                {message && (
                  <p className="notice" role="alert">
                    {message}
                  </p>
                )}
                {!whyNot(open) && (
                  <button className="danger big" disabled={busy || !reason} onClick={() => reason && takeBack(open, reason)}>
                    {busy ? t.working : t.takeBack}
                  </button>
                )}
                <button disabled={busy} onClick={() => look(null)}>
                  {t.keepIt}
                </button>
              </section>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
