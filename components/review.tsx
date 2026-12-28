"use client";

import { useState } from "react";
import { askText, choiceText, itemFacts, reviewSpeech } from "@/lib/batch-words";
import type { Batch, BatchChoice, BatchItem } from "@/lib/batch-types";
import { formatRupees } from "@/lib/money";
import type { FormEvent } from "@/lib/turn-client";
import { EventForm } from "./event-form";
import { useLanguage } from "./language";
import { Listen } from "./listen";

/** Everything she said, one card each. A card with a question cannot be saved until it is answered or left out. */
export function Review(props: {
  batch: Batch;
  today: string;
  busy: boolean;
  problem: string | null;
  /** The entry the database refused. */
  wrongId: string | null;
  onAnswer: (item: BatchItem, index: number, choice: BatchChoice) => void;
  onEdit: (item: BatchItem, event: FormEvent) => void;
  onDrop: (item: BatchItem) => void;
  onSave: (ids: string[]) => void;
  onCancel: () => void;
}) {
  const { language, say, t } = useLanguage();
  const [editing, setEditing] = useState<string | null>(null);
  const { batch, busy } = props;
  const ready = batch.items.filter((item) => !item.question);
  const open = batch.items.length - ready.length;

  return (
    <section className="stack review" aria-label={say("reviewTitle")}>
      <div className="review-head">
        <div>
          <h2>{say("reviewTitle")}</h2>
          <p className="small">{say("reviewCount", { n: batch.items.length })}</p>
          {open > 0 && <p className="needs">{say("needsAnswer", { n: open })}</p>}
        </div>
        <Listen text={reviewSpeech(say, batch.items, language, props.today)} />
      </div>
      {batch.unclear.length > 0 && (
        <div className="notice" role="alert">
          <p>{say("unclearTitle")}</p>
          <ul>
            {batch.unclear.map((part) => (
              <li key={part}>“{part}”</li>
            ))}
          </ul>
        </div>
      )}
      <ul className="events">
        {batch.items.map((item) =>
          editing === item.id ? (
            <li key={item.id}>
              <EventForm
                today={props.today}
                event={item.event}
                busy={busy}
                onCancel={() => setEditing(null)}
                onDone={(event) => {
                  setEditing(null);
                  props.onEdit(item, event);
                }}
              />
            </li>
          ) : (
            <li key={item.id} className="card event" data-kind={item.event.type} data-open={item.question !== null || item.id === props.wrongId}>
              <p className="kind">{say(`kind_${item.event.type}`)}</p>
              <div className="event-main">
                <p className="person">
                  {item.who?.label ?? item.event.name ?? (item.event.type === "expense" && item.event.category ? say(`cat_${item.event.category}`) : "")}
                  {item.who?.isNew && <span className="badge">{say("newBadge")}</span>}
                </p>
                {item.event.amountPaise !== null && <p className="amount">{formatRupees(item.event.amountPaise)}</p>}
              </div>
              {itemFacts(say, item, language, props.today).map((fact) => (
                <p key={fact} className="fact">
                  {fact}
                </p>
              ))}
              {item.question && <p className="ask">{askText(say, item.question)}</p>}
              {item.question && <Choices item={item} busy={busy} onAnswer={props.onAnswer} />}
              {!item.question && item.choices.length > 0 && (
                <details>
                  <summary>{say("elsewhere")}</summary>
                  <Choices item={item} busy={busy} onAnswer={props.onAnswer} />
                </details>
              )}
              <div className="event-actions">
                <button className="quiet" disabled={busy} aria-label={`${say("edit")}: ${label(item)}`} onClick={() => setEditing(item.id)}>
                  {say("edit")}
                </button>
                <button className="quiet" disabled={busy} aria-label={`${say("leaveOut")}: ${label(item)}`} onClick={() => props.onDrop(item)}>
                  {say("leaveOut")}
                </button>
              </div>
            </li>
          ),
        )}
      </ul>
      {props.problem && (
        <p className="notice" role="alert">
          {props.problem}
        </p>
      )}
      <div className="save-bar">
        {ready.length === 0 && <p className="small">{say("answerFirst")}</p>}
        <button className="primary big" disabled={busy || ready.length === 0 || editing !== null} onClick={() => props.onSave(ready.map(({ id }) => id))}>
          {busy ? t.working : ready.length === 1 ? say("saveOne") : say("saveAll", { n: ready.length })}
        </button>
      </div>
      <button disabled={busy} onClick={props.onCancel}>
        {say("dropAll")}
      </button>
    </section>
  );

  function label(item: BatchItem) {
    return [say(`kind_${item.event.type}`), item.who?.label ?? item.event.name].filter(Boolean).join(", ");
  }
}

function Choices({ item, busy, onAnswer }: { item: BatchItem; busy: boolean; onAnswer: (item: BatchItem, index: number, choice: BatchChoice) => void }) {
  const { say } = useLanguage();
  return (
    <div className="stack choices">
      {item.choices.map((choice, index) => (
        <button key={JSON.stringify(choice)} className="choice" disabled={busy} onClick={() => onAnswer(item, index, choice)}>
          {choiceText(say, choice, item.question)}
        </button>
      ))}
    </div>
  );
}
