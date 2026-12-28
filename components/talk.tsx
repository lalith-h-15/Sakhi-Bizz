"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MAX_SECONDS } from "@/lib/audio";
import { formatRupees } from "@/lib/money";
import { sendRecording } from "@/lib/send-recording";
import type { SpeechError } from "@/lib/speech-errors";
import { STRINGS } from "@/lib/strings";
import { decideTurn, sendCancelConversation, sendChoice, sendTurn } from "@/lib/turn-client";
import type { Card, Open, OpenQuestion, Question, Saved, TurnError } from "@/lib/turn-types";
import { ConfirmCard } from "./confirm-card";
import { TopBar } from "./top-bar";
import { useLanguage } from "./use-language";
import { useRecorder } from "./use-recorder";

/** The answer to the last thing she did. What is waiting for her is kept apart, so an error never hides it. */
type View =
  | { kind: "ready" }
  | { kind: "saved"; payment: Saved; again: boolean }
  | { kind: "aside"; question: Question }
  | { kind: "note"; note: "cancelled" | "sayCorrection" | "cardExpired" }
  | { kind: "speechError"; error: SpeechError }
  | { kind: "turnError"; error: TurnError };

export function Talk({ initial }: { initial: Open | null }) {
  const [language, chooseLanguage] = useLanguage();
  const [view, setView] = useState<View>({ kind: "ready" });
  const [waiting, setWaiting] = useState<Open | null>(initial);
  const [problem, setProblem] = useState<"confirmUnsure" | "changeUnsure" | "changed" | null>(null);
  const [startedOver, setStartedOver] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [heard, setHeard] = useState<string | null>(null);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  // A ref, because two fast taps can both arrive before React re-renders.
  const working = useRef(false);
  const outcome = useRef<HTMLDivElement>(null);
  const t = STRINGS[language];

  // On a small screen the answer would otherwise appear below the fold.
  useEffect(() => {
    if (view.kind !== "ready" || waiting) outcome.current?.scrollIntoView({ block: "nearest" });
  }, [view, waiting]);
  useEffect(() => () => void (clipUrl && URL.revokeObjectURL(clipUrl)), [clipUrl]);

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
    show(await sendTurn(text, language, kind), text);
  }

  async function choose(open: OpenQuestion, index: number) {
    if (working.current) return;
    working.current = true;
    setHeard(null);
    setClipUrl(null);
    setThinking(true);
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

  const recorder = useRecorder(async (clip) => {
    setClipUrl(URL.createObjectURL(clip));
    setThinking(true);
    const reply = await sendRecording(clip, language);
    if ("error" in reply) speechFailed(reply.error);
    else {
      setHeard(reply.transcript);
      await understand(reply.transcript, "voice");
    }
    setThinking(false);
  }, speechFailed);

  async function submitTyped() {
    const text = draft.trim();
    if (!text || working.current) return;
    working.current = true;
    setHeard(null);
    setClipUrl(null);
    setView({ kind: "ready" });
    setThinking(true);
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
    setHeard(null);
    setClipUrl(null);
    void recorder.start();
  }

  const card = waiting && "card" in waiting ? waiting.card : null;
  const question = waiting && "question" in waiting ? waiting : null;
  const busy = thinking || deciding || recorder.phase !== "idle";
  const phase = thinking ? "thinking" : recorder.phase;
  const stateText = {
    idle: card ? t.orSayChange : t.tapToSpeak,
    starting: t.starting,
    listening: `${t.listening} ${recorder.seconds} / ${MAX_SECONDS}`,
    thinking: t.thinking,
  }[phase];

  const mic = (
    <div className="talk" data-small={card !== null}>
      <button
        className="mic"
        data-phase={phase}
        // Not `disabled`, which would take the keyboard focus away just before she needs it to stop.
        aria-disabled={thinking || recorder.phase === "starting"}
        aria-label={recorder.phase === "listening" ? t.stop : t.start}
        onClick={tapMic}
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
    <main className="screen">
      <TopBar page="talk" language={language} disabled={busy} onLanguage={chooseLanguage} />

      {view.kind === "ready" && phase === "idle" && !typing && !waiting && (
        <div className="say">
          {t.trySaying}
          {t.samples.map((sample) => (
            <strong key={sample}>{sample}</strong>
          ))}
          <span className="small">{t.demoOnly}</span>
        </div>
      )}

      {!card && mic}

      <div ref={outcome} className="stack" aria-live="polite">
        {heard !== null && (
          <p className="heard">
            <span className="small">{t.iHeard}</span>
            <span className="transcript">{heard}</span>
          </p>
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
      </div>

      {card && mic}

      {!busy && !typing && (
        <button onClick={() => setTyping(true)}>{t.typeInstead}</button>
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
          <textarea id="typed" rows={2} maxLength={500} value={draft} onChange={(event) => setDraft(event.target.value)} />
          <button className="primary">{t.takeText}</button>
        </form>
      )}

      {clipUrl && !card && (
        <section className="card">
          <h2>{t.yourRecording}</h2>
          {/* Her own voice, with the transcript shown above. */}
          {/* oxlint-disable-next-line jsx-a11y/media-has-caption */}
          <audio controls src={clipUrl} />
        </section>
      )}
    </main>
  );
}
