"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { showDay, showTime } from "@/lib/dates";
import { CATEGORIES } from "@/lib/events";
import { formatRupees } from "@/lib/money";
import type { Outcome, Queue, ReviewShare, SharedEntry } from "@/lib/records";
import { post } from "@/lib/turn-client";
import type { Say, WordKey } from "@/lib/words";
import { useLanguage } from "./language";
import { ReviewLog } from "./share";
import { ReviewShell } from "./shell";

type Reviewer = { name: string; group: string; code: string };
const title = (say: Say, entry: SharedEntry) => {
  const category = CATEGORIES.find((one) => one === entry.category);
  return [say(`kind_${entry.kind}`), entry.kind === "expense" && category ? say(`cat_${category}`) : null, entry.item].filter(Boolean).join(", ");
};
const last = (entry: SharedEntry) => entry.reviews.at(-1)?.outcome ?? null;
const ownerOf = (one: { owner: string | null; business: string | null }) => [one.business, one.owner].filter(Boolean).join(", ") || "–";

export function ReviewQueue({ reviewer, queue }: { reviewer: Reviewer; queue: Queue | null }) {
  const { language, say } = useLanguage();
  return (
    <ReviewShell reviewer={reviewer} title={say("rv_queue")}>
      <section className="card">
        <h2>{say("rv_code")}</h2>
        <p className="code-word">{reviewer.code}</p>
        <p className="small">{say("rv_codeHelp")}</p>
      </section>
      {!queue && <p className="notice" role="alert">{say("loadFailed")}</p>}
      {queue?.length === 0 && <p className="start-here">{say("rv_empty")}</p>}
      <ul className="events">
        {queue?.map((one) => (
          <li key={one.id}>
            <Link className="card bank-row" href={`/review/${one.id}`} prefetch={false}>
              <span className="person">{ownerOf(one)}</span>
              {one.practice && <span className="practice">{say("practiceBanner")}</span>}
              <span>{one.purpose}</span>
              <span className="small">{say("entriesN", { n: one.entries })}. {say("sharedUntil", { day: showDay(one.expiresOn, language) })}</span>
              <span className={one.waiting > 0 ? "needs" : "small"}>{say(one.waiting > 0 ? "rv_waiting" : "rv_allDone", { n: one.waiting })}</span>
            </Link>
          </li>
        ))}
      </ul>
    </ReviewShell>
  );
}

export function ReviewList({ reviewer, share }: { reviewer: Reviewer; share: ReviewShare }) {
  const { language, say } = useLanguage();
  return (
    <ReviewShell reviewer={reviewer} title={ownerOf(share)}>
      <Link href="/review" prefetch={false}>← {say("rv_queue")}</Link>
      {share.practice && <p className="practice">{say("practiceBanner")}</p>}
      <section className="card">
        <h2>{say("whyShare")}</h2>
        <p>{share.purpose}</p>
        <p className="small">{say(share.withNames ? "rv_names" : "rv_noNames")} {say(share.withDocuments ? "rv_documents" : "rv_noDocuments")}</p>
        <p className="small">{say("rv_scope")}</p>
      </section>
      <ul className="owed">
        {share.entries.map((entry) => (
          <li key={entry.turnId}>
            <Link href={`/review/${share.id}/${entry.turnId}`} prefetch={false}>
              <strong>{title(say, entry)}</strong>
              <span className="small line">{[entry.customerName, showDay(entry.on, language)].filter(Boolean).join(", ")}</span>
              <span className="tag" data-state={last(entry) ?? "open"}>{entry.withdrawn ? say("rv_withdrawn") : last(entry) ? say(`out_${last(entry)!}`) : say("rv_notYet")}</span>
            </Link>
            <strong className="owes">{formatRupees(entry.amountPaise)}</strong>
          </li>
        ))}
      </ul>
    </ReviewShell>
  );
}

const OUTCOMES: { outcome: Outcome; style: string }[] = [{ outcome: "attested", style: "primary" }, { outcome: "clarify", style: "" }, { outcome: "disputed", style: "" }, { outcome: "personal", style: "" }];

export function ReviewOne({ reviewer, share, entry }: { reviewer: Reviewer; share: ReviewShare; entry: SharedEntry }) {
  const { language, say, t } = useLanguage();
  const router = useRouter();
  const [chosen, setChosen] = useState<Outcome | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<WordKey | null>(null);
  const [done, setDone] = useState(false);

  async function send() {
    if (!chosen) return;
    if (chosen !== "attested" && note.trim().length < 3) return setProblem("rv_needNote");
    setBusy(true);
    const reply = await post("/api/reviews", { shareId: share.id, turnId: entry.turnId, outcome: chosen, note: note.trim() || null });
    setBusy(false);
    setProblem(reply?.ok ? null : reply?.body.result === "withdrawn" ? "rv_withdrawn" : reply?.body.error === "not_found" || reply?.body.result === "not_found" ? "rv_gone" : "saveFailed");
    if (!reply?.ok) return;
    setDone(true);
    setChosen(null);
    setNote("");
    router.refresh();
  }
  return (
    <ReviewShell reviewer={reviewer} title={title(say, entry)}>
      <Link href={`/review/${share.id}`} prefetch={false}>← {ownerOf(share)}</Link>
      {share.practice && <p className="practice">{say("practiceBanner")}</p>}
      <section className="card">
        <p className="amount">{formatRupees(entry.amountPaise)}</p>
        <dl className="facts">
          <dt>{say("happenedOn")}</dt>
          <dd>{showDay(entry.on, language)}</dd>
          {entry.customerName && <><dt>{say("col_customer")}</dt><dd>{entry.customerName}</dd></>}
          {entry.method && <><dt>{say("f_method")}</dt><dd>{say(`method_${entry.method}`)}</dd></>}
        </dl>
      </section>
      <section className="card">
        <h2>{say("evidence")}</h2>
        {(entry.evidence.length ? entry.evidence : (["self_reported"] as const)).map((level) => <p key={level}>{say(`proof_${level}`)}</p>)}
        {entry.documents.map((one) => (
          <a key={one.id} href={`/api/reviews/${share.id}/document/${one.id}`} download>{say("openDocument")}, {showTime(one.at, language)}</a>
        ))}
        {entry.documents.length === 0 && <p className="small">{say(share.withDocuments ? "rv_none" : "rv_noDocuments")}</p>}
      </section>
      {entry.reviews.length > 0 && (
        <section className="card">
          <h2>{say("rv_history")}</h2>
          <ReviewLog lines={entry.reviews} />
        </section>
      )}
      {done && <output className="card">✓ {say("rv_done")}</output>}
      {entry.withdrawn ? (
        <p className="notice">{say("rv_withdrawn")}</p>
      ) : (
        <section className="card">
          <h2>{say("rv_what")}</h2>
          <p className="small">{say("rv_whatHelp")}</p>
          <div className="stack choices">
            {OUTCOMES.map(({ outcome }) => (
              <button key={outcome} className="choice" aria-pressed={chosen === outcome} disabled={busy} onClick={() => { setChosen(outcome); setDone(false); setProblem(null); }}>
                {say(`do_${outcome}`)}
                <span className="small line">{say(`doHelp_${outcome}`)}</span>
              </button>
            ))}
          </div>
          {chosen && (
            <form className="form" onSubmit={(event) => { event.preventDefault(); void send(); }}>
              <label htmlFor="review-note">{say(chosen === "attested" ? "rv_noteMaybe" : "rv_note")}</label>
              <textarea id="review-note" rows={2} maxLength={300} value={note} onChange={(change) => setNote(change.target.value)} />
              <button className="primary big" disabled={busy}>{busy ? t.working : say(`send_${chosen}`)}</button>
            </form>
          )}
          {problem && <p className="notice" role="alert">{say(problem)}</p>}
        </section>
      )}
    </ReviewShell>
  );
}
