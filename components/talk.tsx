"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { MAX_SECONDS } from "@/lib/audio";
import { formatRupees } from "@/lib/money";
import { sendRecording } from "@/lib/send-recording";
import type { SpeechError } from "@/lib/speech-errors";
import type { Batch, BatchReply, SavedLine } from "@/lib/batch-types";
import { savedText } from "@/lib/batch-words";
import { decideTurn, sendBatch, sendCancelConversation, sendChoice, sendTurn, type BatchWish } from "@/lib/turn-client";
import type { Card, Open, OpenQuestion, Question, Saved, TurnError } from "@/lib/turn-types";
import { ConfirmCard } from "./confirm-card";
import { EventForm } from "./event-form";
import { useLanguage } from "./language";
import { Review } from "./review";
import { Shell } from "./shell";
import { usePress } from "./use-press";
import { useRecorder } from "./use-recorder";

/** The answer to the last thing she did. What is waiting for her is kept apart, so an error never hides it. */
type View =
  | { kind: "ready" }
  | { kind: "saved"; payment: Saved; again: boolean }
  | { kind: "savedList"; lines: SavedLine[]; again: boolean }
  | { kind: "notList"; unclear: string[]; full: boolean }
  | { kind: "aside"; question: Question }
  | { kind: "note"; note: "cancelled" | "sayCorrection" | "cardExpired" }
  | { kind: "speechError"; error: SpeechError }
  | { kind: "turnError"; error: TurnError };

/** Errors that happen before there is a recording to send. */
const MIC_ERRORS = new Set<SpeechError>(["mic_blocked", "mic_missing", "mic_busy", "record_failed", "too_short", "silent"]);

export function Talk({ initial, initialBatch, today, isNew, way }: { initial: Open | null; initialBatch: Batch | null; today: string; isNew: boolean; way: "voice" | "text" | "assisted" }) {
  const { language, t, say } = useLanguage();
  const [view, setView] = useState<View>({ kind: "ready" });
  const [waiting, setWaiting] = useState<Open | null>(initial);
  const [problem, setProblem] = useState<"confirmUnsure" | "changeUnsure" | "changed" | null>(null);
  const [startedOver, setStartedOver] = useState(false);
  const [batch, setBatch] = useState<Batch | null>(initialBatch);
  const [batchProblem, setBatchProblem] = useState<"listChanged" | "refused" | "saveUnsure" | null>(null);
  const [wrongId, setWrongId] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  /** She is correcting the words of the last recording, so they take the place of the old ones. */
  const [fixing, setFixing] = useState(false);
  const [thinking, setThinking] = useState<false | "speech" | "words">(false);
  const [deciding, setDeciding] = useState(false);
  const [heard, setHeard] = useState<string | null>(null);
  const [clip, setClip] = useState<{ blob: Blob; url: string } | null>(null);
  const [typing, setTyping] = useState(way === "text");
  const [draft, setDraft] = useState("");
  // A ref, because two fast taps can both arrive before React re-renders.
  const working = useRef(false);
  const outcome = useRef<HTMLDivElement>(null);

  // On a small screen the answer would otherwise appear below the fold.
  useEffect(() => {
    if (view.kind !== "ready" || waiting) outcome.current?.scrollIntoView({ block: "nearest" });
  }, [view, waiting]);
  // A long list starts at its top, not at its end.
  const listId = batch?.id;
  useEffect(() => {
    if (listId) outcome.current?.scrollIntoView({ block: "start" });
  }, [listId]);
  useEffect(() => () => void (clip && URL.revokeObjectURL(clip.url)), [clip]);

  /** Speech, typing and tapping a choice all end up here. */
  function show(reply: Awaited<ReturnType<typeof sendTurn>>, text: string | null) {
    setProblem(null);
    setStartedOver("startedOver" in reply && reply.startedOver);
    // Her words go in the box, so she can fix them without starting over.
    if (text !== null) setDraft(text);
    if ("error" in reply) {
      if (reply.open !== undefined) setWaiting(reply.open);
      if (text !== null) setTyping(true);
      setView({ kind: "turnError", error: reply.error });
    } else if (reply.state === "batch" || reply.state === "batch_changed" || reply.state === "batch_aside") {
      setWaiting(null);
      setBatch(reply.batch);
      setWrongId(null);
      setBatchProblem(reply.state === "batch_changed" ? "listChanged" : null);
      setTyping(reply.state === "batch_aside");
      setFixing(false);
      setView(reply.state === "batch_aside" ? { kind: "notList", unclear: reply.unclear, full: reply.full } : { kind: "ready" });
    } else if (reply.state === "aside") {
      setWaiting(reply.open);
      setTyping(true);
      setView({ kind: "aside", question: reply.question });
    } else if (reply.state === "pending_confirmation") {
      setTyping(false);
      setWaiting({ card: reply.card });
      setView({ kind: "ready" });
    } else {
      if (text !== null) setTyping(true);
      setWaiting({ question: reply.question, choices: reply.choices, step: reply.step });
      setView({ kind: "ready" });
    }
  }

  async function understand(text: string, kind: "voice" | "typed") {
    setThinking("words");
    show(await sendTurn(text, language, kind, kind === "typed" && fixing), text);
  }

  /** Every change to the list goes through the server, which works out customers, orders and balances again. */
  async function changeList(wish: BatchWish): Promise<boolean> {
    if (working.current) return false;
    working.current = true;
    setDeciding(true);
    const reply: BatchReply | { error: TurnError } = await sendBatch(wish, language);
    setDeciding(false);
    working.current = false;
    setWrongId(null);
    setBatchProblem(null);
    if ("error" in reply) {
      if (wish.action === "confirm" && reply.error !== "signed_out") setBatchProblem("saveUnsure");
      else setView({ kind: "turnError", error: reply.error });
      return false;
    }
    setBatch(reply.batch);
    if (reply.state === "batch_saved") {
      setDraft("");
      setHeard(null);
      setClip(null);
      setTyping(false);
      setView({ kind: "savedList", lines: reply.saved, again: reply.again });
    } else if (reply.state === "batch_refused") {
      setWrongId(reply.itemId);
      setBatchProblem("refused");
    } else {
      if (reply.state === "batch_changed") setBatchProblem("listChanged");
      if (wish.action === "cancel") {
        setDraft("");
        setHeard(null);
        setTyping(false);
      }
      setView(wish.action === "cancel" && reply.state === "batch" ? { kind: "note", note: "cancelled" } : { kind: "ready" });
    }
    return true;
  }

  async function choose(open: OpenQuestion, index: number) {
    if (working.current) return;
    working.current = true;
    setHeard(null);
    setClip(null);
    setThinking("words");
    show(await sendChoice(index, open.step, language), null);
    setThinking(false);
    working.current = false;
  }

  async function startOver() {
    if (working.current) return;
    working.current = true;
    setDeciding(true);
    const ok = await sendCancelConversation();
    setDeciding(false);
    working.current = false;
    setStartedOver(false);
    if (!ok) return setView({ kind: "turnError", error: "offline" });
    setWaiting(null);
    setTyping(false);
    setDraft("");
    setHeard(null);
    setView({ kind: "note", note: "cancelled" });
  }

  function speechFailed(error: SpeechError) {
    setTyping(true);
    setView({ kind: "speechError", error });
  }

  async function readClip(blob: Blob) {
    setThinking("speech");
    const reply = await sendRecording(blob, language);
    if ("error" in reply) speechFailed(reply.error);
    else {
      setHeard(reply.transcript);
      await understand(reply.transcript, "voice");
    }
    setThinking(false);
  }
  const recorder = useRecorder((blob) => {
    setClip({ blob, url: URL.createObjectURL(blob) });
    void readClip(blob);
  }, speechFailed);

  /** The recording is never thrown away because a service failed. */
  async function sendClipAgain() {
    if (!clip || working.current) return;
    working.current = true;
    setView({ kind: "ready" });
    await readClip(clip.blob);
    working.current = false;
  }

  async function submitTyped() {
    const text = draft.trim();
    if (!text || working.current) return;
    working.current = true;
    setHeard(null);
    setClip(null);
    setView({ kind: "ready" });
    await understand(text, "typed");
    setThinking(false);
    working.current = false;
  }

  async function decide(card: Card, action: "confirm" | "correct" | "cancel") {
    if (working.current) return;
    working.current = true;
    setDeciding(true);
    const expected = action === "confirm" ? { balanceBeforePaise: card.balanceBeforePaise, advanceBeforePaise: card.advanceBeforePaise } : undefined;
    const reply = await decideTurn(card.turnId, action, expected);
    setDeciding(false);
    working.current = false;
    setProblem(null);
    setStartedOver(false);
    // Every other answer means that this card is finished.
    if (reply !== "unknown" && reply !== "signed_out" && (typeof reply !== "object" || reply.result !== "stale")) setWaiting(null);

    if (reply === "unknown") {
      setProblem(action === "confirm" ? "confirmUnsure" : "changeUnsure");
    } else if (reply === "signed_out") {
      setView({ kind: "turnError", error: "signed_out" });
    } else if (reply.result === "stale") {
      setWaiting({ card: reply.card });
      setProblem("changed");
    } else if (reply.result === "confirmed" || reply.result === "already_confirmed") {
      setDraft("");
      setView({ kind: "saved", payment: reply.payment, again: reply.result === "already_confirmed" });
    } else if (reply.result === "over_balance" || reply.result === "over_available") {
      setTyping(true);
      const name = card.customerNote ? `${card.customerName}, ${card.customerNote}` : card.customerName;
      setView({
        kind: "aside",
        question:
          reply.result === "over_balance"
            ? { ask: "too_much", name, balancePaise: reply.balancePaise }
            : { ask: "advance_too_much", name, availablePaise: reply.availablePaise },
      });
    } else if (reply.result === "cancelled") {
      setTyping(action === "correct");
      if (action === "cancel") setDraft("");
      setView({ kind: "note", note: action === "correct" ? "sayCorrection" : "cancelled" });
    } else {
      setTyping(true);
      setView({ kind: "note", note: "cardExpired" });
    }
  }

  function tapMic() {
    if (recorder.phase === "listening") return recorder.stop();
    if (working.current || thinking || recorder.phase === "starting") return;
    setView({ kind: "ready" });
    setProblem(null);
    setBatchProblem(null);
    setHeard(null);
    setClip(null);
    setFixing(false);
    setWriting(false);
    void recorder.start();
  }

  const press = usePress({ listening: recorder.phase === "listening", onTap: tapMic, stop: recorder.stop, cancel: recorder.cancel });

  const card = waiting && "card" in waiting ? waiting.card : null;
  const question = waiting && "question" in waiting ? waiting : null;
  const busy = thinking !== false || deciding || recorder.phase !== "idle";
  const phase = thinking ? "thinking" : recorder.phase;
  const stateText = {
    idle: card ? t.orSayChange : batch ? say("sayMore") : t.tapToSpeak,
    starting: t.starting,
    listening: `${t.listening} ${recorder.seconds} / ${MAX_SECONDS}`,
    thinking: thinking === "speech" ? say("toWords") : t.thinking,
  }[phase];
  const small = card !== null || batch !== null;

  const mic = (
    <div className="talk" data-small={small} data-tour="talk">
      <button
        className="mic"
        data-phase={phase}
        // Grows with her voice, so she can see that the phone hears her.
        style={{ "--level": recorder.level } as CSSProperties}
        // Not `disabled`, which would take the keyboard focus away just before she needs it to stop.
        aria-disabled={thinking !== false || deciding || recorder.phase === "starting"}
        aria-label={recorder.phase === "listening" ? t.stop : t.start}
        {...press}
      >
        {recorder.phase === "listening" ? (
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <rect x="5" y="5" width="14" height="14" rx="3" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <rect x="9" y="2.5" width="6" height="11.5" rx="3" fill="currentColor" />
            <path d="M5 11.5a7 7 0 0 0 14 0M12 18.5V22" />
          </svg>
        )}
      </button>
      {/* The seconds tick is visual only, so a screen reader is not interrupted every second. */}
      <p className="state" aria-hidden={phase === "listening"}>
        {stateText}
      </p>
      {recorder.phase === "starting" && (
        <button className="cancel" onClick={recorder.cancelStart}>
          {t.cancel}
        </button>
      )}
    </div>
  );

  return (
    <Shell page="talk" disabled={busy}>
      {isNew && view.kind === "ready" && !waiting && !batch && <p className="start-here">{say("emptyStart")}</p>}

      {way === "assisted" && !waiting && !batch && (
        <Link className="button primary big" href="/assist" prefetch={false}>
          {say("assistStart")}
        </Link>
      )}
      {!small && mic}

      {view.kind === "ready" && phase === "idle" && !typing && !writing && !waiting && !batch && (
        <div className="say">
          {t.trySaying}
          {[say("sampleMany"), t.samples[0]].map((sample) => (
            <strong key={sample}>“{sample}”</strong>
          ))}
          <span className="small">{say("safeNote")}</span>
        </div>
      )}

      <div ref={outcome} className="stack" aria-live="polite">
        {heard !== null && (
          <p className="heard">
            <span className="small">{t.iHeard}</span>
            <span className="transcript">{heard}</span>
            {batch && !busy && !typing && (
              <button
                className="quiet"
                onClick={() => {
                  setDraft(heard);
                  setFixing(true);
                  setTyping(true);
                }}
              >
                {say("fixWords")}
              </button>
            )}
          </p>
        )}

        {view.kind === "savedList" && (
          <section className="card saved">
            <h2>✓ {view.lines.length === 1 ? say("savedOne") : say("savedMany", { n: view.lines.length })}</h2>
            <ul className="owed">
              {view.lines.map((line) => (
                <li key={line.turnId}>
                  <span>
                    {savedText(say, line)}
                    {(line.kind === "payment" || line.kind === "refund") && (
                      <>
                        <br />
                        <Link href={`/history/${line.turnId}`} prefetch={false}>
                          {say("receipt")}
                        </Link>
                      </>
                    )}
                  </span>
                  {line.kind !== "customer" && <strong className="owes">{formatRupees(line.amountPaise)}</strong>}
                </li>
              ))}
            </ul>
            {view.again && <p className="small">{t.alreadySaved}</p>}
            {batch && <p>{say("stillOnList")}</p>}
            <Link className="button primary" href="/today" prefetch={false}>
              {t.seeToday}
            </Link>
          </section>
        )}
        {view.kind === "notList" && (
          <section className="card question">
            <p className="ask">{say(view.full ? "listFull" : view.unclear.length > 0 ? "unclearTitle" : "nothingFound")}</p>
            {view.unclear.map((part) => (
              <p key={part}>“{part}”</p>
            ))}
            <p className="small">{t.nothingSaved}</p>
          </section>
        )}

        {view.kind === "saved" && (
          <section className="card saved">
            <h2>✓ {t.saved}</h2>
            <p className="person">
              {view.payment.customerName}
              {view.payment.customerNote && <span className="small">{view.payment.customerNote}</span>}
            </p>
            <p className="amount">{formatRupees(view.payment.amountPaise)}</p>
            {view.payment.balancePaise !== null && (
              <p>
                {view.payment.item}:{" "}
                <strong>{view.payment.balancePaise > 0 ? t.owesStill(formatRupees(view.payment.balancePaise)) : t.allPaid}</strong>
              </p>
            )}
            {(view.payment.kind === "use_advance" || view.payment.orderPaise < view.payment.amountPaise) && (
              <p>{t.advanceLeft(formatRupees(view.payment.advancePaise))}</p>
            )}
            {view.again && <p className="small">{t.alreadySaved}</p>}
            <Link className="button primary" href="/today" prefetch={false}>
              {t.seeToday}
            </Link>
          </section>
        )}
        {view.kind === "aside" && (
          <section className="card question">
            <p className="ask">{t.question(view.question)}</p>
            <p className="small">{waiting ? t.nothingSaved : `${t.sayAgain} ${t.nothingSaved}`}</p>
          </section>
        )}
        {view.kind === "note" && (
          <p className="card">
            {t[view.note]} <strong>{t.nothingSaved}</strong>
          </p>
        )}
        {view.kind === "speechError" && (
          <p className="notice" role="alert">
            {t.errors[view.error]} <strong>{t.nothingSaved}</strong>
            {(view.error === "mic_blocked" || view.error === "mic_missing" || view.error === "mic_busy" || view.error === "silent") && (
              <Link href="/check" prefetch={false}>
                {say("checkMic")}
              </Link>
            )}
            {clip && !MIC_ERRORS.has(view.error) && (
              <>
                <span>{say("recordingKept")}</span>
                <button disabled={busy} onClick={sendClipAgain}>
                  {say("sameRecording")}
                </button>
              </>
            )}
          </p>
        )}
        {view.kind === "turnError" && (
          <p className="notice" role="alert">
            {t.turnErrors[view.error]} <strong>{t.nothingSaved}</strong>
          </p>
        )}
        {startedOver && <p className="small">{t.startedOver}</p>}
        {card && (
          <ConfirmCard
            t={t}
            card={card}
            busy={busy}
            problem={problem === "changed" ? t.turnErrors.changed : problem && t[problem]}
            onConfirm={() => decide(card, "confirm")}
            onCorrect={() => decide(card, "correct")}
            onCancel={() => decide(card, "cancel")}
          />
        )}
        {question && (
          <section className="card question">
            {view.kind === "aside" ? (
              <p>
                <span className="small">{t.stillWaiting}</span> <strong>{t.question(question.question)}</strong>
              </p>
            ) : (
              <p className="ask">{t.question(question.question)}</p>
            )}
            {question.choices.map((choice, index) => (
              <button key={`${index} ${t.choice(choice)}`} className="choice" disabled={busy} onClick={() => choose(question, index)}>
                {t.choice(choice)}
              </button>
            ))}
            <p className="small">
              {question.choices.length > 0 ? t.tapOrSay : t.sayAgain} {t.nothingSaved}
            </p>
            <button disabled={busy} onClick={startOver}>
              {t.cancel}
            </button>
          </section>
        )}
        {batch && (
          <Review
            batch={batch}
            today={today}
            busy={busy}
            problem={batchProblem && say(batchProblem)}
            wrongId={wrongId}
            onAnswer={(item, index, choice) => changeList({ action: "answer", batch: place(batch), id: item.id, index, choice })}
            onEdit={(item, event) => changeList({ action: "edit", batch: place(batch), id: item.id, event, customerId: null })}
            onDrop={(item) => changeList({ action: "drop", batch: place(batch), id: item.id })}
            onSave={(ids) => changeList({ action: "confirm", batch: place(batch), ids })}
            onCancel={() => changeList({ action: "cancel", batch: place(batch) })}
          />
        )}
      </div>

      {small && mic}

      {!busy && !typing && !writing && (
        <div className="stack">
          <div className="pair">
            <button onClick={() => setTyping(true)}>{t.typeInstead}</button>
            <button onClick={() => setWriting(true)}>{say("fillForm")}</button>
          </div>
          {way !== "assisted" && (
            <Link className="button" href="/assist" prefetch={false}>
              {say("assistStart")}
            </Link>
          )}
        </div>
      )}
      {writing && (
        <EventForm
          today={today}
          busy={busy}
          onCancel={() => setWriting(false)}
          onDone={(event, advancePaise) => {
            // What she wrote stays in the form until it has really arrived.
            void changeList({ action: "add", batch: batch && place(batch), event, advancePaise, customerId: null }).then((arrived) => {
              if (!arrived) return;
              setWriting(false);
              setWaiting(null);
            });
          }}
        />
      )}
      {!busy && typing && (
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            void submitTyped();
          }}
        >
          <label htmlFor="typed">{t.typeInstead}</label>
          <textarea id="typed" rows={3} maxLength={1000} value={draft} onChange={(event) => setDraft(event.target.value)} />
          <button className="primary">{t.takeText}</button>
        </form>
      )}

      {clip && !small && (
        <section className="card">
          <h2>{t.yourRecording}</h2>
          {/* Her own voice, with the transcript shown above. */}
          {/* oxlint-disable-next-line jsx-a11y/media-has-caption */}
          <audio controls src={clip.url} />
        </section>
      )}
    </Shell>
  );
}

const place = ({ id, version }: Batch) => ({ id, version });
