"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { EVENT_KINDS } from "@/lib/events";
import type { Entry } from "@/lib/turn-types";
import { Download } from "./download";
import { Entries } from "./entries";
import { useLanguage } from "./language";
import { Shell } from "./shell";

type Filter = { from: string; to: string; kind: string; q: string };
type Props = { page: { entries: Entry[]; more: boolean } | null; filter: Filter; customer: { id: string; name: string } | null; later: boolean };

export function History({ page, filter, customer, later }: Props) {
  const { say } = useLanguage();
  const router = useRouter();
  const last = page?.entries.at(-1);
  const now = Object.fromEntries(Object.entries({ ...filter, customer: customer?.id ?? "" }).filter(([, value]) => value));
  const address = (more: Record<string, string> = {}) => new URLSearchParams({ ...now, ...more }).toString();
  const filtered = Object.keys(now).length > 0;

  return (
    <Shell page="history" title={say("history")}>
      <search>
      <form className="stack" action="/history">
        <div className="search">
          <input type="search" name="q" aria-label={say("searchHistory")} placeholder={say("searchShort")} defaultValue={filter.q} maxLength={80} />
          <button className="primary">{say("search")}</button>
        </div>
        {customer && <input type="hidden" name="customer" value={customer.id} />}
        <details open={!!(filter.kind || filter.from || filter.to)}>
          <summary>{say("filters")}</summary>
          <div className="form">
            <label htmlFor="kind">{say("col_type")}</label>
            <select id="kind" name="kind" defaultValue={filter.kind}>
              <option value="">{say("everything")}</option>
              {EVENT_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {say(`kind_${kind}`)}
                </option>
              ))}
              <option value="reversed">{say("reversedOnly")}</option>
            </select>
            <div className="pair">
              <div>
                <label htmlFor="from">{say("from")}</label>
                <input id="from" type="date" name="from" defaultValue={filter.from} />
              </div>
              <div>
                <label htmlFor="to">{say("until")}</label>
                <input id="to" type="date" name="to" defaultValue={filter.to} />
              </div>
            </div>
            <button>{say("show")}</button>
          </div>
        </details>
      </form>
      </search>
      {filtered && (
        <p className="chosen">
          {customer && <strong>{customer.name}</strong>}
          <Link href="/history" prefetch={false}>
            {say("clear")}
          </Link>
        </p>
      )}
      {page ? (
        <Entries title={say("r_entries")} empty={say(filtered || later ? "noHistory" : "emptyStart")} entries={page.entries} onChanged={() => router.refresh()} />
      ) : (
        <p className="notice" role="alert">
          {say("loadFailed")}
        </p>
      )}
      <div className="pair">
        {later && (
          <Link className="button" href={`/history?${address()}`} prefetch={false}>
            {say("newest")}
          </Link>
        )}
        {page?.more && last && (
          <Link className="button" href={`/history?${address({ before: `${last.on}_${last.seq}` })}`} prefetch={false}>
            {say("older")}
          </Link>
        )}
      </div>
      {page && page.entries.length > 0 && (
        <section className="stack">
          <h2>{say("download")}</h2>
          <Download address={`/api/reports/download?file=history&${address()}`} label="downloadPdf" />
          <Download address={`/api/reports/download?file=history&as=csv&${address()}`} label="downloadCsv" />
        </section>
      )}
    </Shell>
  );
}
