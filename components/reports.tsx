"use client";

import Link from "next/link";
import type { Report } from "@/lib/book";
import { showDay, type Period, type Range } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import { reportRows } from "@/lib/report-rows";
import type { Analytics } from "@/lib/records";
import { Analysis, type ComparedWith } from "./analysis";
import { Download } from "./download";
import { Icon } from "./icons";
import { useLanguage } from "./language";
import { PeriodPicker } from "./period";
import { Shell } from "./shell";

type Props = { today: string; range: Range & { period: Period | null; bad: boolean }; earlier: Range | null; later: Range | null; report: Report | null; figures: Analytics | null; compared: ComparedWith };
const TONE: Record<string, string> = { r_received: "received", r_orders: "ordered", r_due: "total", r_expenses: "spent" };

export function Reports({ today, range, earlier, later, report, figures, compared }: Props) {
  const { language, say } = useLanguage();
  const address = (days: Range) => `/reports?from=${days.from}&to=${days.to}`;
  const rows = report ? reportRows(report, say, language) : [];
  const most = Math.max(1, ...(report?.days ?? []).flatMap((day) => [day.receivedPaise, day.expensePaise]));

  return (
    <Shell page="reports" title={say("overview")}>
      <PeriodPicker page="/reports" period={range.period} range={range} today={today} />
      {range.bad && (
        <p className="notice" role="alert">
          {say("badDates")}
        </p>
      )}
      <nav className="steps" aria-label={say("period")}>
        {earlier ? (
          <Link className="button" href={address(earlier)} prefetch={false} aria-label={say("earlier")}>
            <Icon name="left" />
          </Link>
        ) : (
          <span />
        )}
        <strong className="range">{range.from === range.to ? showDay(range.from, language, "long") : `${showDay(range.from, language)} – ${showDay(range.to, language)}`}</strong>
        {later ? (
          <Link className="button" href={address(later)} prefetch={false} aria-label={say("later")}>
            <Icon name="right" />
          </Link>
        ) : (
          <span />
        )}
      </nav>
      {!report && (
        <p className="notice" role="alert">
          {say("loadFailed")}
        </p>
      )}
      {report && (
        <>
          {report.entryCount === 0 && <p className="start-here">{say("r_empty")}</p>}
          <div className="tiles" data-tour="report">
            {rows
              .filter(({ strong }) => strong)
              .map((row) => (
                <section key={row.name} className={`card ${TONE[row.name]}`}>
                  <h2>{say(row.name)}</h2>
                  <p className="amount">{formatRupees(row.paise ?? 0)}</p>
                  <p className="small">{row.help}</p>
                </section>
              ))}
          </div>
          {figures && compared !== undefined ? (
            <Analysis range={range} report={report} figures={figures} compared={compared} />
          ) : (
            <p className="notice" role="alert">
              {say("loadFailed")}
            </p>
          )}
          {report.entryCount > 0 && (
            <Link className="button" href={`/history?from=${range.from}&to=${range.to}`} prefetch={false}>
              {say("seeEntries")}
            </Link>
          )}
          <dl className="card facts report-facts">
            {rows
              .filter(({ strong }) => !strong)
              .map((row) => (
                <div key={row.name}>
                  <dt>
                    {say(row.name)}
                    {row.help && <span className="small line">{row.help}</span>}
                  </dt>
                  <dd>{row.paise === undefined ? row.count : formatRupees(row.paise)}</dd>
                </div>
              ))}
          </dl>
          {report.expenses.length > 0 && (
            <section className="stack">
              <h2>{say("r_byExpense")}</h2>
              <ul className="owed">
                {report.expenses.map((line) => (
                  <li key={line.category}>
                    {say(`cat_${line.category}`)}
                    <strong className="owes">{formatRupees(line.paise)}</strong>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {report.customers.length > 0 && (
            <section className="stack">
              <h2>{say("r_byCustomer")}</h2>
              <ul className="owed by-customer">
                {report.customers.map((one) => (
                  <li key={one.id}>
                    <Link href={`/customers/${one.id}`} prefetch={false}>
                      <strong>{one.name}</strong>
                      {one.note && <span className="small"> {one.note}</span>}
                      {one.orderedPaise > 0 && <span className="small line">{`${say("r_orders")}: ${formatRupees(one.orderedPaise)}`}</span>}
                      {one.refundPaise > 0 && <span className="small line">{`${say("r_refunds")}: ${formatRupees(one.refundPaise)}`}</span>}
                    </Link>
                    <span className="owes">
                      <strong>{formatRupees(one.receivedPaise)}</strong>
                      {one.duePaise > 0 && <span className="small">{say("stillDue", { amount: formatRupees(one.duePaise) })}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {range.from !== range.to && report.days.length > 0 && (
            <section className="stack">
              <h2>{say("r_byDay")}</h2>
              <p className="legend small">
                <span className="dot in" /> {say("r_received")} <span className="dot out" /> {say("r_expenses")}
              </p>
              <ul className="owed days">
                {report.days.map((day) => (
                  <li key={day.day}>
                    <Link href={address({ from: day.day, to: day.day })} prefetch={false}>
                      {showDay(day.day, language)}
                    </Link>
                    <span className="owes">
                      <strong>{formatRupees(day.receivedPaise)}</strong>
                      {day.expensePaise > 0 && <span className="small">{`− ${formatRupees(day.expensePaise)}`}</span>}
                    </span>
                    <span className="bars" aria-hidden="true">
                      <span className="bar in" style={{ width: `${(day.receivedPaise / most) * 100}%` }} />
                      <span className="bar out" style={{ width: `${(day.expensePaise / most) * 100}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="stack">
            <h2>{say("download")}</h2>
            <Download address={`/api/reports/download?file=report&from=${range.from}&to=${range.to}`} label="downloadPdf" />
            <Download address={`/api/reports/download?file=report&as=csv&from=${range.from}&to=${range.to}`} label="downloadCsv" />
          </section>
        </>
      )}
    </Shell>
  );
}
