"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { EntryDetail } from "@/lib/book";
import { showQuantity } from "@/lib/catalogue";
import { showDay, showTime } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import { shrinkPhoto } from "@/lib/shrink-photo";
import type { ReversalReason } from "@/lib/turn-types";
import type { WordKey } from "@/lib/words";
import { Download } from "./download";
import { Entries, entryTitle } from "./entries";
import { useLanguage } from "./language";
import { ReviewLog } from "./share";
import { Shell } from "./shell";

const EVENT_WORDS: Record<string, WordKey> = {
  proposed: "ev_proposed", confirmed: "ev_confirmed", payment_saved: "ev_payment_saved", advance_saved: "ev_payment_saved", advance_used: "ev_advance_used", reversed: "ev_reversed" };

export function EntryPage({ entry }: { entry: EntryDetail }) {
  const { language, t, say } = useLanguage();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState<WordKey | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const levels = entry.evidence.length > 0 ? entry.evidence : (["self_reported"] as const);

  async function addDocument(file: File | undefined) {
    if (!file || adding) return;
    setAdding(true);
    const small = await shrinkPhoto(file);
    const reply = small && (await fetch(`/api/entries/${entry.turnId}/document`, { method: "POST", body: small, signal: AbortSignal.timeout(60_000) }).catch(() => null));
    setAdding(false);
    if (picker.current) picker.current.value = "";
    setNote(reply?.ok ? "proofAdded" : reply?.status === 409 ? "proofTooMany" : "proofFailed");
    if (reply?.ok) router.refresh();
  }

  return (
    <Shell page="history" title={say(`kind_${entry.kind}`)}>
      <Link href="/history" prefetch={false}>
        ← {say("history")}
      </Link>
      <section className="card">
        {entry.customerId && entry.customerName && (
          <p className="person">
            <Link href={`/customers/${entry.customerId}`} prefetch={false}>
              {entry.customerName}
            </Link>
            {entry.customerNote && <span className="small">{entry.customerNote}</span>}
          </p>
        )}
        {entry.kind !== "customer" && <p className="amount">{entry.reversed ? <s>{formatRupees(entry.amountPaise)}</s> : formatRupees(entry.amountPaise)}</p>}
        {entry.reversed && <p className="taken-back">{t.takenBack(t.reasons[entry.reversed.reason])}</p>}
        <dl className="facts">
          {entry.kind !== "customer" && (
            <>
              <dt>{say("forWhat")}</dt>
              <dd>{entryTitle(say, entry) || t.advance}</dd>
            </>
          )}
          {entry.beforePaise !== null && (
            <>
              <dt>{say("priceWas")}</dt>
              <dd>{formatRupees(entry.beforePaise)}</dd>
            </>
          )}
          {entry.quantityMilli !== null && (
            <>
              <dt>{say("f_quantity")}</dt>
              <dd>
                {showQuantity(entry.quantityMilli)} {entry.listed && say(`unit_${entry.listed.unit}`)}
              </dd>
            </>
          )}
          {entry.listed?.pricePaise != null && (
            <>
              <dt>{say("listPriceThen")}</dt>
              <dd>
                {formatRupees(entry.listed.pricePaise)} {say(`per_${entry.listed.unit}`)}
              </dd>
            </>
          )}
          {entry.method && (
            <>
              <dt>{say("f_method")}</dt>
              <dd>{say(`method_${entry.method}`)}</dd>
            </>
          )}
          <dt>{say("happenedOn")}</dt>
          <dd>{showDay(entry.on, language)}</dd>
          <dt>{say("savedOn")}</dt>
          <dd>{showTime(entry.savedAt, language)}</dd>
          {entry.balanceBeforePaise !== null && !entry.reversed && (
            <>
              <dt>{t.owesNow}</dt>
              <dd>{formatRupees(entry.balanceBeforePaise)}</dd>
            </>
          )}
          {entry.receipt && (
            <>
              <dt>{say("receiptNo")}</dt>
              <dd>{entry.receipt}</dd>
            </>
          )}
        </dl>
        {(entry.kind === "payment" || entry.kind === "refund") && !entry.reversed && (
          <Download address={`/api/receipts/${entry.turnId}`} method="POST" label="getReceipt" primary />
        )}
      </section>

      <section className="card">
        <h2>{say("whereFrom")}</h2>
        <p>{say(`from_${entry.inputKind}`)}</p>
        {entry.said && <p className="transcript">{entry.said}</p>}
        {entry.matched && (
          <p>
            <Link href={`/statements/${entry.matched.rowId}`} prefetch={false}>
              {say("matchedRow", { file: entry.matched.fileName })}
            </Link>
            <span className="small line">{[entry.matched.counterparty, entry.matched.reference, showDay(entry.matched.on, language)].filter(Boolean).join(", ")}</span>
          </p>
        )}
        {entry.undoneMatches && entry.undoneMatches.length > 0 && (
          <div className="taken-back">
            <p>
              <strong>{say("undoneMatchTitle")}</strong>
            </p>
            <p className="small">{say("undoneMatchStatus")}</p>
            {entry.undoneMatches.map((prev) => (
              <p key={`${prev.rowId}-${prev.voidedAt}`} className="small">
                <Link href={`/statements/${prev.rowId}`} prefetch={false}>
                  {say("matchedRow", { file: prev.fileName })}
                </Link>
                {" · "}
                {formatRupees(prev.amountPaise)}
                <span className="line">{[prev.counterparty, prev.reference, showDay(prev.on, language)].filter(Boolean).join(", ")}</span>
                <span className="line">{showTime(prev.voidedAt, language)}</span>
              </p>
            ))}
          </div>
        )}
      </section>

      {entry.kind !== "customer" && (
        <section className="card">
          <h2>{say("evidence")}</h2>
          {levels.map((level) => (
            <p key={level}>
              <strong>{say(`proof_${level}`)}</strong>
              <span className="small line">{say(`help_${level}`)}</span>
            </p>
          ))}
          {entry.proofs
            .filter(({ hasFile }) => hasFile)
            .map((proof) => (
              <a key={proof.id} href={`/api/documents/${proof.id}`} download>
                {say("openDocument")}, {showTime(proof.at, language)}
              </a>
            ))}
          {!entry.reversed && (
            <label className="button file" data-busy={adding}>
              {adding ? t.working : say("addProof")}
              <input ref={picker} type="file" accept="image/jpeg,image/png,application/pdf" disabled={adding} onChange={(change) => void addDocument(change.target.files?.[0])} />
            </label>
          )}
          {note && (
            <p className={note === "proofAdded" ? "" : "notice"} role={note === "proofAdded" ? "status" : "alert"}>
              {say(note)}
            </p>
          )}
        </section>
      )}

      {entry.reviews.length > 0 && (
        <section className="card">
          <h2>{say("whatReviewer")}</h2>
          <ReviewLog lines={entry.reviews} />
        </section>
      )}

      <section className="card">
        <h2>{say("whatHappened")}</h2>
        <ol className="log">
          {entry.events
            .filter(({ event }) => EVENT_WORDS[event])
            .map((event) => (
              <li key={`${event.at} ${event.event}`}>
                {say(EVENT_WORDS[event.event]!)}
                {event.reason && `: ${t.reasons[event.reason as ReversalReason]}`}
                <span className="small line">{showTime(event.at, language)}</span>
              </li>
            ))}
        </ol>
      </section>

      {!entry.reversed && entry.kind !== "customer" && <Entries title={t.thisIsWrong} empty="" entries={[entry]} onChanged={() => router.refresh()} />}
    </Shell>
  );
}
