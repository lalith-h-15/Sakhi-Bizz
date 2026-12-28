"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { TodaySummary } from "@/lib/ledger";
import { formatRupees } from "@/lib/money";
import { STRINGS } from "@/lib/strings";
import { sendReset } from "@/lib/turn-client";
import type { Entry } from "@/lib/turn-types";
import { Entries } from "./entries";
import { TopBar } from "./top-bar";
import { useLanguage } from "./use-language";

export function Today({ summary, entries }: { summary: TodaySummary | null; entries: Entry[] | null }) {
  const [language, chooseLanguage] = useLanguage();
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [resetting, startReset] = useTransition();
  const router = useRouter();
  const t = STRINGS[language];

  function reset() {
    startReset(async () => {
      const ok = await sendReset();
      setFailed(!ok);
      setAsking(false);
      if (ok) router.refresh();
    });
  }

  const day =
    summary &&
    new Intl.DateTimeFormat(`${language}-IN`, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(summary.day));

  return (
    <main className="screen">
      <TopBar page="today" language={language} disabled={resetting} onLanguage={chooseLanguage} />
      {summary ? (
        <>
          <section className="card total">
            <h2>{t.owedToYou}</h2>
            <p className="amount">{formatRupees(summary.owedPaise)}</p>
          </section>
          <section className="card received">
            <h2>
              {t.receivedToday}, {day}
            </h2>
            <p className="amount">{formatRupees(summary.receivedPaise)}</p>
          </section>
          <section className="stack">
            <h2>{t.whoOwes}</h2>
            {summary.orders.length === 0 && <p>{t.nobodyOwes}</p>}
            <ul className="owed">
              {summary.orders.map((order) => (
                <li key={order.id}>
                  <span>
                    <strong>{order.customerName}</strong>
                    {order.customerNote && <span className="small"> {order.customerNote}</span>}
                    <br />
                    {order.item}
                  </span>
                  <span className="owes">
                    <strong>{formatRupees(order.balancePaise)}</strong>
                    <span className="small">{t.ofTotal(formatRupees(order.totalPaise))}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
          {summary.advances.length > 0 && (
            <section className="stack">
              <h2>{t.unusedAdvances}</h2>
              <p className="small">{t.advancesApart}</p>
              <ul className="owed advances">
                {summary.advances.map((advance) => (
                  <li key={advance.customerId}>
                    <span>
                      <strong>{advance.customerName}</strong>
                      {advance.customerNote && <span className="small"> {advance.customerNote}</span>}
                    </span>
                    <strong className="owes">{formatRupees(advance.leftPaise)}</strong>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <p className="notice" role="alert">
          {t.todayFailed}
        </p>
      )}

      {entries ? (
        <Entries language={language} entries={entries} disabled={resetting} onChanged={() => router.refresh()} />
      ) : (
        summary && (
          <p className="notice" role="alert">
            {t.entriesFailed}
          </p>
        )
      )}

      {failed && (
        <p className="notice" role="alert">
          {t.resetFailed}
        </p>
      )}
      {asking ? (
        <section className="card">
          <p>{t.resetWarning}</p>
          <div className="pair">
            <button className="danger" disabled={resetting} onClick={reset}>
              {resetting ? t.working : t.resetYes}
            </button>
            <button disabled={resetting} onClick={() => setAsking(false)}>
              {t.cancel}
            </button>
          </div>
        </section>
      ) : (
        <button onClick={() => setAsking(true)}>{t.resetDemo}</button>
      )}
    </main>
  );
}
