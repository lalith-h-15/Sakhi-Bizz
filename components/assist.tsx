"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { linePrice, readQuantity, type Unit } from "@/lib/catalogue";
import { addDays } from "@/lib/dates";
import { CATEGORIES, METHODS, type Category, type EventKind, type Method } from "@/lib/events";
import { formatRupees } from "@/lib/money";
import { inRupees, plainNumber, readAmount } from "@/lib/read-amount";
import { sendBatch } from "@/lib/turn-client";
import type { WordKey } from "@/lib/words";
import { useLanguage } from "./language";
import { Shell } from "./shell";

type Records = {
  today: string; batch: { id: string; version: number } | null; customers: { id: string; name: string; note: string | null }[];
  items: { id: string; name: string; unit: Unit; pricePaise: number | null }[];
};
type Kind = Extract<EventKind, "payment" | "order" | "expense">;
type Step = "kind" | "who" | "what" | "amount" | "advance" | "method" | "day";
const STEPS: Record<Kind, Step[]> = { payment: ["kind", "who", "amount", "method", "day"], order: ["kind", "who", "what", "amount", "advance", "day"], expense: ["kind", "what", "amount", "method", "day"] };
type Said = { kind: Kind | null; name: string; customerId: string | null; item: string; category: Category | null; quantity: string; amount: string; advance: string; method: Method | null };
const NOTHING: Said = { kind: null, name: "", customerId: null, item: "", category: null, quantity: "", amount: "", advance: "", method: null };

/** One question at a time, with large buttons. The answers go on the same list that voice and text use, and she confirms there. */
export function Assist({ records }: { records: Records | null }) {
  const { language, say, t } = useLanguage();
  const router = useRouter();
  const [said, setSaid] = useState<Said>(NOTHING);
  const [at, setAt] = useState(0);
  const [problem, setProblem] = useState<WordKey | null>(null);
  const [busy, setBusy] = useState(false);
  const steps = STEPS[said.kind ?? "payment"];
  const step = steps[at]!;

  if (!records) {
    return (
      <Shell page="talk" title={say("assistTitle")}>
        <p className="notice" role="alert">
          {say("loadFailed")}
        </p>
      </Shell>
    );
  }
  const { today, batch, customers, items } = records;
  const next = (more: Partial<Said> = {}) => {
    setProblem(null);
    setSaid({ ...said, ...more });
    setAt(at + 1);
  };
  async function finish(on: string) {
    setBusy(true);
    const { kind, customerId, name, item, category, method } = said;
    const reply = await sendBatch({
      action: "add", batch, customerId, advancePaise: kind === "order" && said.advance ? readAmount(said.advance) : null,
      event: {
        type: kind!, name: kind === "expense" ? null : name.trim(), item: item.trim() || null, amountPaise: readAmount(said.amount), on, dueOn: null,
        category: kind === "expense" ? category : null, method: kind === "order" ? null : method, quantityMilli: kind === "order" ? readQuantity(plainNumber(said.quantity)) : null,
      },
    }, language);
    if (!("error" in reply) && reply.state === "batch") return router.push("/");
    setBusy(false);
    setProblem("saveFailed");
    router.refresh();
  }

  return (
    <Shell page="talk" title={say("assistTitle")}>
      <p className="small" aria-live="polite">
        {said.kind ? say("stepOf", { n: at + 1, total: steps.length }) : say("assistIntro")}
      </p>
      <section className="card assist">
        <h2 className="ask">{say(`as_${step}${step === "what" && said.kind === "expense" ? "Spent" : ""}` as WordKey)}</h2>
        {step === "kind" && (["payment", "order", "expense"] as const).map((kind) => (
          <button key={kind} className="choice big" onClick={() => next({ ...NOTHING, kind })}>
            {say(`as_${kind}`)}
          </button>
        ))}
        {step === "who" && (
          <>
            {customers.slice(0, 30).map((one) => (
              <button key={one.id} className="choice" onClick={() => next({ customerId: one.id, name: one.name })}>
                {one.name}
                {one.note && <span className="small">, {one.note}</span>}
              </button>
            ))}
            <Ask label="newName" value={said.name} onChange={(name) => setSaid({ ...said, name, customerId: null })} onNext={() => (said.name.trim() ? next() : setProblem("f_needName"))} />
          </>
        )}
        {step === "what" && said.kind === "order" && (
          <>
            {items.map((one) => (
              <button key={one.id} className="choice" onClick={() => setSaid({ ...said, item: one.name, amount: one.pricePaise === null ? "" : inRupees(linePrice(one.pricePaise, readQuantity(plainNumber(said.quantity)) ?? 1000)) })} aria-pressed={said.item === one.name}>
                {one.name}
                {one.pricePaise !== null && <span className="small">, {formatRupees(one.pricePaise)} {say(`per_${one.unit}`)}</span>}
              </button>
            ))}
            <Ask
              label="f_item" value={said.item} onChange={(item) => setSaid({ ...said, item })}
              second={{ label: "f_quantity", value: said.quantity, onChange: (quantity) => {
                const listed = items.find(({ name }) => name === said.item);
                const milli = readQuantity(plainNumber(quantity)) ?? 1000;
                setSaid({ ...said, quantity, ...(listed?.pricePaise && { amount: inRupees(linePrice(listed.pricePaise, milli)) }) });
              } }}
              onNext={() => (!said.item.trim() ? setProblem("q_item") : said.quantity.trim() && readQuantity(plainNumber(said.quantity)) === null ? setProblem("f_badQuantity") : next())}
            />
          </>
        )}
        {step === "what" && said.kind === "expense" && (
          <>
            <div className="chips pick">
              {CATEGORIES.map((category) => (
                <button key={category} aria-pressed={said.category === category} onClick={() => setSaid({ ...said, category })}>
                  {say(`cat_${category}`)}
                </button>
              ))}
            </div>
            <Ask label="f_item" value={said.item} onChange={(item) => setSaid({ ...said, item })} onNext={() => (!said.category ? setProblem("chooseCategory") : said.category === "other" && !said.item.trim() ? setProblem("q_item") : next())} />
          </>
        )}
        {step === "amount" && (
          <Ask key="amount" label={said.kind === "order" ? "f_price" : "f_amount"} decimal value={said.amount} onChange={(amount) => setSaid({ ...said, amount })} onNext={() => (readAmount(said.amount) === null ? setProblem("f_badAmount") : next())} />
        )}
        {step === "advance" && (
          <>
            <button className="choice" onClick={() => next({ advance: "" })}>{say("noAdvance")}</button>
            <Ask key="advance" label="f_advance" decimal value={said.advance} onChange={(advance) => setSaid({ ...said, advance })} onNext={() => (said.advance.trim() && readAmount(said.advance) === null ? setProblem("f_badAmount") : next())} />
          </>
        )}
        {step === "method" && (
          <>
            {METHODS.map((method) => (
              <button key={method} className="choice" onClick={() => next({ method })}>{say(`method_${method}`)}</button>
            ))}
            <button className="choice" onClick={() => next({ method: null })}>{say("dontKnow")}</button>
          </>
        )}
        {step === "day" && (
          <>
            <button className="choice" disabled={busy} onClick={() => void finish(today)}>{say("p_today")}</button>
            <button className="choice" disabled={busy} onClick={() => void finish(addDays(today, -1))}>{say("p_yesterday")}</button>
            <form className="form" onSubmit={(event) => { event.preventDefault(); const on = String(new FormData(event.currentTarget).get("on")); if (on) void finish(on); }}>
              <label htmlFor="assist-on">{say("anotherDay")}</label>
              <input id="assist-on" name="on" type="date" required max={today} min={addDays(today, -3650)} />
              <button disabled={busy}>{busy ? t.working : say("nextStep")}</button>
            </form>
          </>
        )}
        {problem && (
          <p className="notice" role="alert">
            {say(problem)}
          </p>
        )}
      </section>
      <p className="small">{say("assistSafe")}</p>
      {at > 0 ? (
        <button disabled={busy} onClick={() => { setProblem(null); setAt(at - 1); }}>{say("back")}</button>
      ) : (
        <Link className="button" href="/" prefetch={false}>{t.talk}</Link>
      )}
    </Shell>
  );
}

function Ask({ label, value, onChange, onNext, decimal, second }: { label: WordKey; value: string; onChange: (value: string) => void; onNext: () => void; decimal?: boolean; second?: { label: WordKey; value: string; onChange: (value: string) => void } }) {
  const { say } = useLanguage();
  return (
    <form className="form" onSubmit={(event) => { event.preventDefault(); onNext(); }}>
      <label htmlFor="assist-text">{say(label)}</label>
      <input id="assist-text" autoComplete="off" maxLength={80} inputMode={decimal ? "decimal" : undefined} value={value} onChange={(change) => onChange(change.target.value)} />
      {second && (
        <>
          <label htmlFor="assist-second">{say(second.label)}</label>
          <input id="assist-second" autoComplete="off" maxLength={12} inputMode="decimal" value={second.value} onChange={(change) => second.onChange(change.target.value)} />
        </>
      )}
      <button className="primary big">{say("nextStep")}</button>
    </form>
  );
}
