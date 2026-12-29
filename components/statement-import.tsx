"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { showDay } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import type { DateOrder, Field, FileProblem, Mapping, RowProblem, Statement } from "@/lib/statement";
import { post } from "@/lib/turn-client";
import type { WordKey } from "@/lib/words";
import { useLanguage } from "./language";
import { Shell } from "./shell";

type Preview = Pick<Statement, "headers" | "sample" | "mapping" | "needs" | "dateOrder" | "skipped"> & {
  counts: { rows: number; in: number; out: number; inPaise: number; outPaise: number; known: number };
  rows: (Omit<Statement["rows"][number], "fingerprint"> & { known: boolean })[];
};
type Done = { new: number; duplicates: number; skipped: number };
const FIELDS: Field[] = ["date", "description", "counterparty", "reference", "amount", "type", "debit", "credit", "status"];
/** The same limit as on the server, without loading its code here. */
const MAX_BYTES = 1_000_000;

const toBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error ?? new Error("unreadable"));
    reader.readAsDataURL(file);
  });

/** Choose a file, look at what was understood, correct it, agree, and only then import. */
export function StatementImport() {
  const { language, say, t } = useLanguage();
  const [source, setSource] = useState<"bank" | "upi">("upi");
  const [chosen, setChosen] = useState<{ name: string; base64: string } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [problem, setProblem] = useState<WordKey | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  async function send(action: "preview" | "import", file: { name: string; base64: string }, mapping: Mapping | null, dateOrder: DateOrder | null) {
    setBusy(true);
    setProblem(null);
    const reply = await post("/api/statements", { action, source, name: file.name, file: file.base64, mapping, dateOrder, agreed });
    setBusy(false);
    if (!reply) return setProblem("noAnswer");
    if (reply.body.state === "preview") setPreview(reply.body as unknown as Preview);
    else if (reply.body.state === "imported") setDone(reply.body as unknown as Done);
    else if (reply.body.state === "problem") {
      setPreview(null);
      setProblem(`file_${reply.body.problem as FileProblem}`);
    } else setProblem(reply.body.error === "busy" ? "waitAMinute" : "file_not_csv");
  }
  async function pick(file: File | undefined) {
    setPreview(null);
    setChosen(null);
    setAgreed(false);
    if (!file) return;
    if (file.size > MAX_BYTES) return setProblem("file_too_big");
    try {
      const next = { name: file.name, base64: await toBase64(file) };
      setChosen(next);
      await send("preview", next, null, null);
    } catch {
      setProblem("file_not_csv");
    }
  }

  if (done) {
    return (
      <Shell page="statements" title={say("importDone")}>
        <section className="card saved">
          <h2>✓ {say("importedN", { n: done.new })}</h2>
          {done.duplicates > 0 && <p>{say("duplicatesN", { n: done.duplicates })}</p>}
          {done.skipped > 0 && <p>{say("skippedN", { n: done.skipped })}</p>}
          <p>{say("notInBusiness")}</p>
          <Link className="button primary" href="/statements" prefetch={false}>
            {say("goThrough")}
          </Link>
        </section>
      </Shell>
    );
  }

  const ready = preview && preview.needs.length === 0 && preview.rows.length > 0;
  return (
    <Shell page="statements" title={say("addStatement")}>
      <p>{say("importIntro")}</p>
      <p className="small">{say("notConnected")}</p>
      <fieldset className="chips pick" aria-label={say("whichStatement")}>
        {(["upi", "bank"] as const).map((one) => (
          <button key={one} type="button" aria-pressed={source === one} onClick={() => setSource(one)}>
            {say(`src_${one}`)}
          </button>
        ))}
      </fieldset>
      <label className="button file primary" data-busy={busy}>
        {busy ? t.working : say(chosen ? "otherFile" : "chooseFile")}
        <input ref={picker} type="file" accept=".csv,text/csv,text/plain" disabled={busy} onChange={(change) => { void pick(change.target.files?.[0]); change.target.value = ""; }} />
      </label>
      {chosen && (
        <p>
          {say("chosenFile")}: <strong>{chosen.name}</strong>
        </p>
      )}
      {!chosen && (
        <p className="small">
          {say("tryWithSample")}{" "}
          <a href="/samples/SYNTHETIC-upi-history.csv" download>
            {say("sampleUpi")}
          </a>
          {", "}
          <a href="/samples/SYNTHETIC-bank-statement.csv" download>
            {say("sampleBank")}
          </a>
        </p>
      )}
      {problem && (
        <p className="notice" role="alert">
          {say(problem)}
        </p>
      )}
      {preview && chosen && (
        <>
          <Columns key={JSON.stringify(preview.mapping)} preview={preview} busy={busy} onRead={(mapping, order) => void send("preview", chosen, mapping, order)} />
          {preview.needs.length === 0 && (
            <>
              <section className="card">
                <h2>{say("whatIRead")}</h2>
                <dl className="facts">
                  <dt>{say("cameInN", { n: preview.counts.in })}</dt>
                  <dd>{formatRupees(preview.counts.inPaise)}</dd>
                  <dt>{say("wentOutN", { n: preview.counts.out })}</dt>
                  <dd>{formatRupees(preview.counts.outPaise)}</dd>
                  <dt>{say("knownN")}</dt>
                  <dd>{preview.counts.known}</dd>
                  <dt>{say("skippedLines")}</dt>
                  <dd>{preview.skipped.length}</dd>
                </dl>
              </section>
              {preview.rows.length === 0 && (
                <p className="notice" role="alert">
                  {say("noRows")}
                </p>
              )}
              <ul className="events rows">
                {preview.rows.map((row) => (
                  <li key={row.line} className="card bank-row" data-direction={row.direction} data-known={row.known}>
                    <span className="event-main">
                      <strong>{row.counterparty || row.description || say("nobodyNamed")}</strong>
                      <span className="amount">
                        {row.direction === "in" ? "+ " : "− "}
                        {formatRupees(row.amountPaise)}
                      </span>
                    </span>
                    <span className="small">
                      {showDay(row.on, language)}
                      {row.reference && `, ${say("refShort")} ${row.reference}`}
                    </span>
                    {row.known && <span className="tag">{say("alreadyThere")}</span>}
                    {row.twin && <span className="tag">{say("twinRow")}</span>}
                  </li>
                ))}
              </ul>
              {preview.counts.rows > preview.rows.length && <p className="small">{say("moreRows", { n: preview.counts.rows - preview.rows.length })}</p>}
            </>
          )}
          {preview.skipped.length > 0 && (
            <details open={preview.rows.length === 0}>
              <summary>{say("skippedTitle", { n: preview.skipped.length })}</summary>
              <ul className="owed">
                {preview.skipped.map((one) => (
                  <li key={one.line}>
                    <span>
                      <strong>{say("lineN", { n: one.line })}</strong>
                      <span className="small line">{say(`skip_${one.why as RowProblem}`)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {ready && (
            <section className="card">
              <label className="agree">
                <input type="checkbox" checked={agreed} onChange={(change) => setAgreed(change.target.checked)} />
                {say("importAgree")}
              </label>
              <p className="small">{say("importKeeps")}</p>
              <button className="primary big" disabled={!agreed || busy} onClick={() => void send("import", chosen, preview.mapping, preview.dateOrder)}>
                {busy ? t.working : say("importNow", { n: preview.counts.rows - preview.counts.known })}
              </button>
            </section>
          )}
        </>
      )}
    </Shell>
  );
}

/** Which column is which. Open by itself when something is missing or could mean two things. */
function Columns({ preview, busy, onRead }: { preview: Preview; busy: boolean; onRead: (mapping: Mapping, order: DateOrder | null) => void }) {
  const { say } = useLanguage();
  const [mapping, setMapping] = useState<Mapping>(preview.mapping);
  const [order, setOrder] = useState<DateOrder | null>(preview.dateOrder);
  const example = preview.sample[0]?.[mapping.date ?? 0] ?? "";
  return (
    <details open={preview.needs.length > 0} className="card">
      <summary>{say("columns")}</summary>
      {preview.needs.map((need) => (
        <p key={need} className="ask">
          {say(`need_${need}`, { example })}
        </p>
      ))}
      {preview.needs.includes("date_order") && (
        <div className="stack choices">
          {(["dmy", "mdy"] as const).map((one) => (
            <button key={one} className="choice" disabled={busy} onClick={() => onRead(mapping, one)}>
              {say(`order_${one}`)}
            </button>
          ))}
        </div>
      )}
      {/* Wide tables scroll, and the keyboard has to reach them. */}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <section className="table" tabIndex={0} aria-label={say("firstLines")}>
        <table>
          <thead>
            <tr>
              {preview.headers.map((header, at) => (
                // Two columns can have the same name.
                // oxlint-disable-next-line react/no-array-index-key
                <th key={at}>{header || at + 1}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {preview.sample.slice(0, 3).map((line) => (
              <tr key={line.join("|")}>
                {preview.headers.map((_, at) => (
                  // oxlint-disable-next-line react/no-array-index-key
                  <td key={at}>{line[at]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          onRead(mapping, order);
        }}
      >
        {FIELDS.map((field) => (
          <div key={field}>
            <label htmlFor={`column-${field}`}>{say(`col_${field}`)}</label>
            <select
              id={`column-${field}`}
              value={mapping[field] ?? ""}
              onChange={(change) => {
                const { [field]: _old, ...rest } = mapping;
                setMapping(change.target.value === "" ? rest : { ...rest, [field]: Number(change.target.value) });
                if (field === "date") setOrder(null);
              }}
            >
              <option value="">{say("noColumn")}</option>
              {preview.headers.map((header, at) => (
                // oxlint-disable-next-line react/no-array-index-key
                <option key={at} value={at}>
                  {header || at + 1}
                </option>
              ))}
            </select>
          </div>
        ))}
        <button disabled={busy}>{say("readAgain")}</button>
      </form>
    </details>
  );
}
