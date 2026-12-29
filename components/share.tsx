"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { showDay, showTime } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import type { ReviewLine, Share } from "@/lib/records";
import { post } from "@/lib/turn-client";
import type { Entry } from "@/lib/turn-types";
import type { WordKey } from "@/lib/words";
import { entryTitle } from "./entries";
import { useLanguage } from "./language";
import { Shell } from "./shell";

export function SharePage({ shares, entries }: { shares: Share[] | null; entries: Entry[] | null }) {
  const { say } = useLanguage();
  const router = useRouter();
  const [making, setMaking] = useState(false);
  const [done, setDone] = useState(false);
  return (
    <Shell page="share" title={say("shareReviewer")}>
      <p>{say("shareIntro")}</p>
      {done && <output className="card">✓ {say("shareMade")}</output>}
      {(!shares || !entries) && <p className="notice" role="alert">{say("loadFailed")}</p>}
      {entries && (making ? (
        <NewShare entries={entries} onCancel={() => setMaking(false)} onDone={() => { setMaking(false); setDone(true); router.refresh(); }} />
      ) : entries.length === 0 ? (
        <p className="start-here">{say("nothingToShare")}</p>
      ) : (
        <button className="primary big" onClick={() => { setDone(false); setMaking(true); }}>{say("newShare")}</button>
      ))}
      {shares && shares.length > 0 && (
        <section className="stack">
          <h2>{say("myShares")}</h2>
          <ul className="events">{shares.map((share) => <OneShare key={share.id} share={share} />)}</ul>
        </section>
      )}
    </Shell>
  );
}

function NewShare({ entries, onCancel, onDone }: { entries: Entry[]; onCancel: () => void; onDone: () => void }) {
  const { language, say, t } = useLanguage();
  const [code, setCode] = useState("");
  const [reviewer, setReviewer] = useState<{ name: string; group: string } | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [purpose, setPurpose] = useState("");
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [documents, setDocuments] = useState(false);
  const [names, setNames] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<WordKey | null>(null);

  async function find() {
    setBusy(true);
    const reply = await post("/api/shares", { action: "find", code });
    setBusy(false);
    const found = (reply?.body.reviewer ?? null) as typeof reviewer;
    setReviewer(found);
    setProblem(!reply ? "noAnswer" : found ? null : "noReviewer");
  }
  async function make() {
    if (chosen.length === 0) return setProblem("chooseEntries");
    if (!purpose.trim()) return setProblem("needPurpose");
    setBusy(true);
    const reply = await post("/api/shares", { action: "create", code, purpose, turnIds: chosen, documents, names, days, agreed });
    setBusy(false);
    if (reply?.ok) onDone();
    else setProblem(reply ? "saveFailed" : "noAnswer");
  }

  return (
    <section className="card form">
      {!reviewer ? (
        <form className="form" onSubmit={(event) => { event.preventDefault(); void find(); }}>
          <label htmlFor="reviewer-code">{say("reviewerCode")}</label>
          <input id="reviewer-code" autoComplete="off" autoCapitalize="characters" maxLength={20} minLength={4} required value={code} onChange={(change) => setCode(change.target.value)} />
          <p className="small">{say("reviewerCodeHelp")}</p>
          <button className="primary" disabled={busy}>{busy ? t.working : say("findReviewer")}</button>
        </form>
      ) : (
        <>
          <p className="person">{reviewer.name}<span className="small">{reviewer.group}</span></p>
          <label htmlFor="purpose">{say("whyShare")}</label>
          <input id="purpose" autoComplete="off" maxLength={120} value={purpose} onChange={(change) => setPurpose(change.target.value)} />
          <h3>{say("whichEntries")}</h3>
          <button type="button" className="quiet" onClick={() => setChosen(chosen.length === entries.length ? [] : entries.map(({ turnId }) => turnId))}>
            {say(chosen.length === entries.length ? "chooseNone" : "chooseAll")}
          </button>
          <ul className="owed pickable">
            {entries.map((entry) => (
              <li key={entry.turnId}>
                <label className="agree">
                  <input type="checkbox" checked={chosen.includes(entry.turnId)} onChange={(change) => setChosen(change.target.checked ? [...chosen, entry.turnId] : chosen.filter((one) => one !== entry.turnId))} />
                  <span>
                    {[say(`kind_${entry.kind}`), entryTitle(say, entry)].filter(Boolean).join(", ")}
                    <span className="small line">{[entry.customerName, showDay(entry.on, language)].filter(Boolean).join(", ")}</span>
                  </span>
                </label>
                <strong className="owes">{formatRupees(entry.amountPaise)}</strong>
              </li>
            ))}
          </ul>
          <h3>{say("whatElse")}</h3>
          <label className="agree"><input type="checkbox" checked={names} onChange={(change) => setNames(change.target.checked)} />{say("withNames")}</label>
          <label className="agree"><input type="checkbox" checked={documents} onChange={(change) => setDocuments(change.target.checked)} />{say("withDocuments")}</label>
          <fieldset className="chips pick" aria-label={say("howLong")}>
            {([7, 30, 90] as const).map((one) => (
              <button key={one} type="button" aria-pressed={days === one} onClick={() => setDays(one)}>{say("daysN", { n: one })}</button>
            ))}
          </fieldset>
          <label className="agree">
            <input type="checkbox" checked={agreed} onChange={(change) => setAgreed(change.target.checked)} />
            {say("shareConsent", { name: reviewer.name, n: chosen.length })}
          </label>
          <button className="primary big" disabled={busy || !agreed} onClick={() => void make()}>{busy ? t.working : say("shareNow", { n: chosen.length })}</button>
        </>
      )}
      {problem && <p className="notice" role="alert">{say(problem)}</p>}
      <button disabled={busy} onClick={onCancel}>{t.cancel}</button>
    </section>
  );
}

/** What a reviewer said and what she answered, oldest first. */
export function ReviewLog({ lines }: { lines: ReviewLine[] }) {
  const { language, say } = useLanguage();
  return (
    <ol className="log">
      {lines.map((line) => (
        <li key={line.at} data-outcome={line.outcome}>
          <strong>{say(`out_${line.outcome}`)}</strong>
          {line.note && <span className="line">“{line.note}”</span>}
          <span className="small line">{line.by}, {showTime(line.at, language)}</span>
        </li>
      ))}
    </ol>
  );
}

function OneShare({ share }: { share: Share }) {
  const { language, say, t } = useLanguage();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<WordKey | null>(null);
  const open = share.items.filter(({ reviews }) => ["clarify", "disputed", "personal"].includes(reviews.at(-1)?.outcome ?? ""));

  async function send(body: object) {
    setBusy(true);
    const reply = await post("/api/shares", body);
    setBusy(false);
    setProblem(reply?.ok ? null : "saveFailed");
    if (reply?.ok) setAsking(false);
    router.refresh();
    return reply?.ok ?? false;
  }
  return (
    <li className="card">
      <p className="person">{share.reviewer}<span className="small">{share.group}</span></p>
      <p>{share.purpose}</p>
      <p className="small">
        {share.active ? say("sharedUntil", { day: showDay(share.expiresOn, language) }) : say(share.revokedAt ? "shareEnded" : "shareOver")}. {say("entriesN", { n: share.items.length })}.{" "}
        {say(share.withNames ? "namesSeen" : "namesHidden")} {say(share.withDocuments ? "documentsSeen" : "documentsHidden")}
      </p>
      {open.length > 0 && <p className="needs">{say("needsAnswer", { n: open.length })}</p>}
      <details open={open.length > 0}>
        <summary>{say("whatReviewer")}</summary>
        <ul className="owed">
          {share.items.map(({ entry, opened, reviews }) => (
            <li key={entry.turnId}>
              <Link href={`/history/${entry.turnId}`} prefetch={false}>
                {[say(`kind_${entry.kind}`), entryTitle(say, entry)].filter(Boolean).join(", ")}
                <span className="small line">{showDay(entry.on, language)}</span>
              </Link>
              <strong className="owes">{formatRupees(entry.amountPaise)}</strong>
              <div className="wide stack">
                {reviews.length === 0 ? <p className="small">{say(opened ? "openedOnly" : "notOpened")}</p> : <ReviewLog lines={reviews} />}
                {share.active && ["clarify", "disputed", "personal"].includes(reviews.at(-1)?.outcome ?? "") && (
                  <form
                    className="form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const form = event.currentTarget;
                      void send({ action: "answer", id: share.id, turnId: entry.turnId, note: String(new FormData(form).get("note")) }).then((ok) => ok && form.reset());
                    }}
                  >
                    <label htmlFor={`answer-${entry.turnId}`}>{say("yourAnswer")}</label>
                    <input id={`answer-${entry.turnId}`} name="note" required minLength={3} maxLength={300} autoComplete="off" />
                    <button disabled={busy}>{say("sendAnswer")}</button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      </details>
      {problem && <p className="notice" role="alert">{say(problem)}</p>}
      {share.active && (asking ? (
        <div className="stack">
          <p>{say("endShareSure")}</p>
          <div className="pair">
            <button className="danger" disabled={busy} onClick={() => void send({ action: "end", id: share.id })}>{say("endShare")}</button>
            <button disabled={busy} onClick={() => setAsking(false)}>{t.keepIt}</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setAsking(true)}>{say("endShare")}</button>
      ))}
    </li>
  );
}
