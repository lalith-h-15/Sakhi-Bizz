"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { showDay, showTime } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import type { BankRow, RowState, StatementBook, View } from "@/lib/records";
import type { WordKey } from "@/lib/words";
import { useLanguage } from "./language";
import { Shell } from "./shell";

export const stateWord = (state: RowState): WordKey => `st_${state}`;
const VIEWS: View[] = ["todo", "business", "private", "all"];

export function Statements({ view, offset, book }: { view: View; offset: number; book: StatementBook | null }) {
  const { language, say } = useLanguage();
  return (
    <Shell page="statements" title={say("statements")}>
      <p>{say("statementsIntro")}</p>
      <Link className="button primary" href="/statements/new" prefetch={false} data-tour="add-statement">
        {say("addStatement")}
      </Link>
      {!book && (
        <p className="notice" role="alert">
          {say("loadFailed")}
        </p>
      )}
      {book && (
        <>
          <nav className="chips" aria-label={say("statements")}>
            {VIEWS.map((one) => (
              <Link key={one} className="chip" href={`/statements?view=${one}`} prefetch={false} aria-current={view === one ? "page" : undefined}>
                {say(`view_${one}`)} <strong>{book.counts[one]}</strong>
              </Link>
            ))}
          </nav>
          {view === "todo" && book.counts.todo > 0 && <p className="small">{say("todoHelp")}</p>}
          {book.rows.length === 0 && <p className="start-here">{say(book.counts.all === 0 ? "noStatements" : view === "todo" ? "allDecided" : "nothingHere")}</p>}
          <ul className="events rows">
            {book.rows.map((row) => (
              <li key={row.id}>
                <Row row={row} />
              </li>
            ))}
          </ul>
          {(offset > 0 || book.more) && (
            <nav className="pair" aria-label={say("older")}>
              {offset > 0 ? (
                <Link className="button" href={`/statements?view=${view}`} prefetch={false}>
                  {say("newest")}
                </Link>
              ) : (
                <span />
              )}
              {book.more && (
                <Link className="button" href={`/statements?view=${view}&skip=${offset + 30}`} prefetch={false}>
                  {say("older")}
                </Link>
              )}
            </nav>
          )}
          {book.imports.length > 0 && (
            <details>
              <summary>{say("importHistory")}</summary>
              <ul className="owed">
                {book.imports.map((one) => (
                  <li key={one.id}>
                    <span>
                      <strong>{one.fileName}</strong>
                      <span className="small line">
                        {say(`src_${one.source}`)}, {showTime(one.at, language)}
                      </span>
                      <span className="small line">{say("importCounts", { n: one.new, d: one.duplicates, s: one.skipped })}</span>
                    </span>
                    {one.removedAt ? <span className="small">{say("importRemoved")}</span> : <Remove id={one.id} name={one.fileName} />}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </Shell>
  );
}

export function Row({ row }: { row: BankRow }) {
  const { language, say } = useLanguage();
  return (
    <Link className="card bank-row" data-direction={row.direction} href={`/statements/${row.id}`} prefetch={false}>
      <span className="event-main">
        <strong>{row.counterparty || row.description || say("nobodyNamed")}</strong>
        <span className="amount">
          {row.direction === "in" ? "+ " : "− "}
          {formatRupees(row.amountPaise)}
        </span>
      </span>
      <span className="small">
        {say(row.direction === "in" ? "cameIn" : "wentOut")}, {showDay(row.on, language)}
      </span>
      <span className="tag" data-state={row.state}>
        {say(stateWord(row.state))}
        {row.entry && `: ${[say(`kind_${row.entry.kind}`), row.entry.customerName].filter(Boolean).join(", ")}`}
      </span>
    </Link>
  );
}

function Remove({ id, name }: { id: string; name: string }) {
  const { say, t } = useLanguage();
  const router = useRouter();
  const [state, setState] = useState<"idle" | "asking" | "busy" | "failed">("idle");
  if (state === "idle") {
    return (
      <button className="quiet" aria-label={`${say("removeImport")}: ${name}`} onClick={() => setState("asking")}>
        {say("removeImport")}
      </button>
    );
  }
  return (
    <div className="stack wide">
      <p>{say(state === "failed" ? "saveFailed" : "removeImportSure")}</p>
      <div className="pair">
        <button
          className="danger"
          disabled={state === "busy"}
          onClick={async () => {
            setState("busy");
            const reply = await fetch(`/api/statements/${id}`, { method: "DELETE" }).catch(() => null);
            setState(reply?.ok ? "idle" : "failed");
            router.refresh();
          }}
        >
          {say("removeImport")}
        </button>
        <button onClick={() => setState("idle")}>{t.keepIt}</button>
      </div>
    </div>
  );
}
