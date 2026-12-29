"use client";

import Link from "next/link";
import { change, compareParts, insights, type Compared, type Insight } from "@/lib/analysis";
import type { Report } from "@/lib/book";
import { showQuantity } from "@/lib/catalogue";
import { showDay, type Range } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import type { Analytics } from "@/lib/records";
import { moneyLeft } from "@/lib/report-rows";
import type { WordKey } from "@/lib/words";
import { Icon } from "./icons";
import { useLanguage } from "./language";
import { Trend } from "./trend";

export type ComparedWith = { range: Range; figures: Analytics; report: Report } | null;
const signed = (paise: number) => (paise < 0 ? `−${formatRupees(-paise)}` : formatRupees(paise));

/** Everything the records say about these days. Each figure is a sum from the database, and each remark names its numbers. */
export function Analysis({ range, report, figures, compared }: { range: Range; report: Report; figures: Analytics; compared: ComparedWith }) {
  const { language, say } = useLanguage();
  const days = (one: Range) => (one.from === one.to ? showDay(one.from, language) : `${showDay(one.from, language)} – ${showDay(one.to, language)}`);
  const remarks = compared ? insights(figures, compared.figures, report) : [];
  const undecided = figures.bank.undecidedIn + figures.bank.undecidedOut;
  const kept = figures.bank.personal + figures.bank.household + figures.bank.excluded;
  const cash = figures.methods.filter(({ method }) => method === "cash").reduce((sum, { paise }) => sum + paise, 0);
  const digital = figures.methods.filter(({ method }) => method === "upi" || method === "bank").reduce((sum, { paise }) => sum + paise, 0);
  const others = figures.methods.reduce((sum, { paise }) => sum + paise, 0) - cash - digital;
  const kinds = (kind: "product" | "service" | null) => figures.items.filter((item) => item.kind === kind);
  const comparable = compared && (compared.figures.orderCount > 0 || compared.report.entryCount > 0);
  const movers = compared ? compareParts(figures.categories, compared.figures.categories).filter(({ trend }) => trend !== "steady").toSorted((a, b) => Math.abs(b.paise - b.beforePaise) - Math.abs(a.paise - a.beforePaise)) : [];

  return (
    <>
      {undecided > 0 && (
        <Link className="card waiting" href="/statements" prefetch={false}>
          <Icon name="match" />
          <span>
            <strong>{say("undecidedN", { n: undecided })}</strong>
            <span className="small line">{say("undecidedSums", { in: formatRupees(figures.bank.undecidedInPaise), out: formatRupees(figures.bank.undecidedOutPaise) })}</span>
          </span>
        </Link>
      )}
      {kept > 0 && <p className="small">{say("keptOut", { n: kept })}</p>}
      {remarks.length > 0 && compared && (
        <section className="card remarks">
          <h2>{say("noticed")}</h2>
          <ul>
            {remarks.map((remark) => (
              <li key={remark.say}>{remarkText(remark)}</li>
            ))}
          </ul>
          <p className="small">{say("noticedHow", { days: days(compared.range) })}</p>
        </section>
      )}
      <Trend key={range.from + range.to} trend={figures.trend} step={figures.step} />
      <section className="card">
        <h2>{say("comparedWith", { days: compared ? days(compared.range) : "–" })}</h2>
        {!compared && <p className="notice">{say("loadFailed")}</p>}
        {compared && !comparable && <p>{say("nothingBefore")}</p>}
        {compared && comparable && (
          <dl className="facts compare">
            <Versus name="a_sales" now={figures.salesPaise} before={compared.figures.salesPaise} good="up" />
            <Versus name="r_received" now={report.receivedPaise} before={compared.report.receivedPaise} good="up" />
            <Versus name="r_expenses" now={report.expensePaise} before={compared.report.expensePaise} good="none" />
            <Versus name="r_left" now={moneyLeft(report)} before={moneyLeft(compared.report)} good="up" />
            <Versus name="a_orders" now={figures.orderCount} before={compared.figures.orderCount} good="up" plain />
          </dl>
        )}
      </section>
      {figures.orderCount > 0 && (
        <>
          <Parts title="a_byCategory" parts={figures.categories.map((one) => ({ key: one.name ?? "", name: one.name ?? say("noCategory"), paise: one.paise, note: say("ordersN", { n: one.orders }) }))} />
          {movers.length > 0 && comparable && (
            <section className="card">
              <h2>{say("movers")}</h2>
              <ul className="owed">
                {movers.map((one) => (
                  <Mover key={one.key} one={one} />
                ))}
              </ul>
            </section>
          )}
          {([["product", "a_byProduct"], ["service", "a_byService"], [null, "a_unlisted"]] as const).map(([kind, title]) => (
            <Parts
              key={title}
              title={title}
              parts={kinds(kind).map((one) => ({
                key: one.id ?? one.name, name: one.name, paise: one.paise,
                note: [say("ordersN", { n: one.orders }), one.unit && `${showQuantity(one.quantityMilli)} ${say(`unit_${one.unit}`)}`].filter(Boolean).join(" · "),
              }))}
            />
          ))}
        </>
      )}
      {report.receivedPaise > 0 && (
        <section className="card">
          <h2>{say("a_methods")}</h2>
          <dl className="facts">
            <dt>{say("a_cash")}</dt>
            <dd>{formatRupees(cash)}</dd>
            <dt>{say("a_digital")}</dt>
            <dd>{formatRupees(digital)}</dd>
            {others > 0 && (
              <>
                <dt>{say("a_notSaid")}</dt>
                <dd>{formatRupees(others)}</dd>
              </>
            )}
          </dl>
        </section>
      )}
    </>
  );

  function remarkText(one: Insight): string {
    const values: Record<string, string | number> = { ...one };
    for (const key of ["paise", "beforePaise", "receivedPaise"]) if (key in values) values[key.replace("Paise", "").replace("paise", "amount")] = formatRupees(Number(values[key]));
    return say(one.say, values);
  }
}

function Versus({ name, now, before, good, plain }: { name: WordKey; now: number; before: number; good: "up" | "none"; plain?: boolean }) {
  const { say } = useLanguage();
  const percent = change(now, before);
  const show = (value: number) => (plain ? String(value) : signed(value));
  return (
    <>
      <dt>
        {say(name)}
        <span className="small line">{say("before", { value: show(before) })}</span>
      </dt>
      <dd>
        <strong>{show(now)}</strong>
        {percent !== null && percent !== 0 && (
          <span className="small line delta" data-way={good === "none" ? "none" : percent > 0 ? "up" : "down"}>
            {percent > 0 ? "▲" : "▼"} {Math.abs(percent)}%
          </span>
        )}
      </dd>
    </>
  );
}

function Mover({ one }: { one: Compared }) {
  const { say } = useLanguage();
  return (
    <li>
      <span>
        <strong>{one.name ?? say("noCategory")}</strong>
        <span className="small line">{say("fromTo", { before: formatRupees(one.beforePaise), now: formatRupees(one.paise) })}</span>
      </span>
      <span className="owes delta" data-way={one.paise > one.beforePaise ? "up" : "down"}>
        {one.paise > one.beforePaise ? "▲" : "▼"} {say(`way_${one.trend}`)}
        {one.percent !== null && one.trend !== "stopped" && ` ${Math.abs(one.percent)}%`}
      </span>
    </li>
  );
}

function Parts({ title, parts }: { title: WordKey; parts: { key: string; name: string; paise: number; note: string }[] }) {
  const { say } = useLanguage();
  const most = Math.max(1, ...parts.map(({ paise }) => paise));
  if (parts.length === 0) return null;
  return (
    <section className="card">
      <h2>{say(title)}</h2>
      <ul className="owed parts">
        {parts.map((part) => (
          <li key={part.key}>
            <span>
              {part.name}
              <span className="small line">{part.note}</span>
            </span>
            <strong className="owes">{formatRupees(part.paise)}</strong>
            <span className="bars" aria-hidden="true">
              <span className="bar sold" style={{ width: `${(part.paise / most) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
