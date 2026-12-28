"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { Language } from "@/lib/languages";
import { formatRupees } from "@/lib/money";
import { STRINGS } from "@/lib/strings";
import { sendReversal } from "@/lib/turn-client";
import { REVERSAL_REASONS, type Entry, type ReversalReason } from "@/lib/turn-types";

type Notice = "reversed" | "advanceInUse" | "changed" | "unsure" | "signedOut" | "gone";

/** What she confirmed lately, newest first. A wrong entry can be taken back. It stays in the list, marked. */
export function Entries(props: { language: Language; entries: Entry[]; disabled: boolean; onChanged: () => void }) {
  const t = STRINGS[props.language];
  const [open, setOpen] = useState<Entry | null>(null);
  const [reason, setReason] = useState<ReversalReason | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  // A ref, because two fast taps can both arrive before React re-renders.
  const working = useRef(false);

  function look(entry: Entry | null) {
    setOpen(entry);
    setReason(null);
    setNotice(entry?.advanceInUse ? "advanceInUse" : null);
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
    if (reply.result === "stale" || reply.result === "advance_in_use") {
      setOpen(reply.entry);
      return setNotice(reply.result === "stale" ? "changed" : "advanceInUse");
    }
    setOpen(null);
    setNotice(reply.result === "not_found" ? "gone" : "reversed");
    props.onChanged();
  }

  const when = new Intl.DateTimeFormat(`${props.language}-IN`, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const message = notice && {
    reversed: t.reversedDone,
    advanceInUse: t.advanceInUse,
    changed: t.turnErrors.changed,
    unsure: t.reverseUnsure,
    signedOut: t.turnErrors.signed_out,
    gone: t.cardExpired,
  }[notice];

  return (
    <section className="stack">
      <h2>{t.recentEntries}</h2>
      {props.entries.length === 0 && <p>{t.noEntries}</p>}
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
              <strong>{entry.customerName}</strong>
              {entry.customerNote && <span className="small"> {entry.customerNote}</span>}
              <br />
              {entry.kind === "use_advance" ? `${t.useAdvance}: ${entry.item}` : (entry.item ?? t.advance)}
              <br />
              <span className="small">{when.format(new Date(entry.savedAt))}</span>
              {entry.reversed && <span className="small taken-back">{t.takenBack(t.reasons[entry.reversed.reason])}</span>}
            </span>
            <span className="owes">
              {entry.reversed ? <s>{formatRupees(entry.amountPaise)}</s> : <strong>{formatRupees(entry.amountPaise)}</strong>}
              {!entry.reversed && (
                <button
                  aria-label={`${t.thisIsWrong}: ${entry.customerName}, ${formatRupees(entry.amountPaise)}`}
                  aria-expanded={open?.turnId === entry.turnId}
                  disabled={busy || props.disabled}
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
                  {open.customerName}
                  {open.customerNote && <span className="small">{open.customerNote}</span>}
                </p>
                <p className="amount">{formatRupees(open.amountPaise)}</p>
                {!open.advanceInUse && (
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
                {!open.advanceInUse && (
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
