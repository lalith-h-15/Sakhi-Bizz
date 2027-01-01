"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { showDay } from "@/lib/dates";
import type { TodaySummary } from "@/lib/ledger";
import { formatRupees } from "@/lib/money";
import { sendDemoSeed } from "@/lib/turn-client";
import type { Entry } from "@/lib/turn-types";
import { Entries } from "./entries";
import { useLanguage } from "./language";
import { Shell } from "./shell";
import { useVisitor } from "./visitor";

export function Today({
  summary,
  entries,
  spentPaise,
  canDemoSeed = false,
  undecided,
  businessName = null,
}: {
  summary: TodaySummary | null;
  entries: Entry[] | null;
  spentPaise: number | null;
  canDemoSeed?: boolean;
  undecided?: { count: number; amountPaise: number };
  businessName?: string | null;
}) {
  const { language, t, say } = useLanguage();
  const router = useRouter();
  const visitor = useVisitor();
  const [seeding, setSeeding] = useState(false);
  const [seedFailed, setSeedFailed] = useState(false);
  const empty = summary && entries?.length === 0 && summary.orders.length === 0;

  async function loadDemo() {
    if (seeding) return;
    setSeeding(true);
    setSeedFailed(false);
    const ok = await sendDemoSeed();
    setSeeding(false);
    if (ok) router.refresh();
    else setSeedFailed(true);
  }

  return (
    <Shell page="today" title={businessName ?? undefined}>
      {summary ? (
        <>
          {empty && (
            <div className="start-here stack">
              <p>{say("emptyStart")}</p>
              <Link className="button primary" href="/" prefetch={false} data-tour="talk">
                {t.talk}
              </Link>
              {canDemoSeed && (
                <button disabled={seeding} onClick={() => void loadDemo()}>
                  {seeding ? t.working : say("demoLoad")}
                </button>
              )}
              {seedFailed && (
                <p className="notice" role="alert">
                  {say("saveFailed")}
                </p>
              )}
            </div>
          )}
          <section className="card total">
            <h2>{t.owedToYou}</h2>
            <p className="amount">{formatRupees(summary.owedPaise)}</p>
            <details className="small">
              <summary>{say("whyThisNumber")}</summary>
              <p>{say("whyOwedHelp")}</p>
              {summary.orders.length > 0 && (
                <ul className="log">
                  {summary.orders.map((order) => (
                    <li key={order.id}>
                      {order.customerName} — {order.item}: {formatRupees(order.balancePaise)} ({t.ofTotal(formatRupees(order.totalPaise))})
                    </li>
                  ))}
                </ul>
              )}
            </details>
          </section>
          <section className="card received">
            <h2>
              {t.receivedToday}, {showDay(summary.day, language)}
            </h2>
            <p className="amount">{formatRupees(summary.receivedPaise)}</p>
            <details className="small">
              <summary>{say("whyThisNumber")}</summary>
              <p>{say("whyReceivedHelp")}</p>
            </details>
          </section>
          {undecided && undecided.count > 0 && (
            <section className="card stack">
              <h2>{say("undecidedSummary")}</h2>
              <p className="amount">{formatRupees(undecided.amountPaise)}</p>
              <p className="small">
                {say("entriesN", { n: undecided.count })} · {say("undecidedSummaryHelp")}
              </p>
              <Link className="button" href="/statements" prefetch={false}>
                {say("whyUndecidedCta")}
              </Link>
            </section>
          )}
          {spentPaise !== null && (
            <section className="card spent">
              <h2>{say("spentToday")}</h2>
              <p className="amount">{formatRupees(spentPaise)}</p>
            </section>
          )}
          <Link className="button" href={visitor ? "/reports" : "/reports?period=today"} prefetch={false}>
            {say(visitor ? "vs_charts" : "todayReport")}
          </Link>
          {summary.dueSoon.length > 0 && (
            <section className="stack">
              <h2>{say("dueSoon")}</h2>
              <ul className="owed due">
                {summary.dueSoon.map((order) => (
                  <li key={order.id}>
                    <Link href={`/customers/${order.customerId}`} prefetch={false}>
                      <strong>{order.customerName}</strong>
                      <br />
                      {order.item}
                    </Link>
                    <span className={order.dueOn < summary.day ? "owes late" : "owes"}>
                      {say(order.dueOn < summary.day ? "overdue" : "dueWord", { day: showDay(order.dueOn, language) })}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="stack">
            <h2>{t.whoOwes}</h2>
            {summary.orders.length === 0 && <p>{t.nobodyOwes}</p>}
            <ul className="owed">
              {summary.orders.map((order) => (
                <li key={order.id}>
                  <Link href={`/customers/${order.customerId}`} prefetch={false}>
                    <strong>{order.customerName}</strong>
                    {order.customerNote && <span className="small"> {order.customerNote}</span>}
                    <br />
                    {order.item}
                  </Link>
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
                    <Link href={`/customers/${advance.customerId}`} prefetch={false}>
                      <strong>{advance.customerName}</strong>
                      {advance.customerNote && <span className="small"> {advance.customerNote}</span>}
                    </Link>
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
        <>
          <Entries title={t.recentEntries} empty={t.noEntries} entries={entries} onChanged={() => router.refresh()} />
          {entries.length > 0 && (
            <Link className="button" href="/history" prefetch={false}>
              {say("seeAll")}
            </Link>
          )}
        </>
      ) : (
        summary && (
          <p className="notice" role="alert">
            {t.entriesFailed}
          </p>
        )
      )}
    </Shell>
  );
}
