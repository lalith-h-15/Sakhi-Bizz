"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CustomerDetail } from "@/lib/book";
import { indiaToday, showDay } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import { post, sendBatch, type FormEvent } from "@/lib/turn-client";
import type { Entry } from "@/lib/turn-types";
import { Download } from "./download";
import { Entries } from "./entries";
import { EventForm } from "./event-form";
import { useLanguage } from "./language";
import { Shell } from "./shell";

type Props = { customer: CustomerDetail; history: { entries: Entry[]; more: boolean } | null; batch: { id: string; version: number } | null };

export function Customer({ customer, history, batch }: Props) {
  const { language, t, say } = useLanguage();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function saveDetails(form: FormData) {
    setBusy(true);
    const reply = await post(`/api/customers/${customer.id}`, { name: String(form.get("name")), note: String(form.get("note")) });
    setBusy(false);
    setFailed(!reply?.ok);
    if (!reply?.ok) return;
    setEditing(false);
    router.refresh();
  }

  /** Puts it on the review list. Nothing changes in her book before she confirms it there. */
  async function toList(event: FormEvent, advancePaise: number | null = null) {
    setBusy(true);
    const reply = await sendBatch({ action: "add", batch, event, advancePaise, customerId: event.name === customer.name ? customer.id : null }, language);
    setBusy(false);
    if ("error" in reply || reply.state !== "batch") {
      setFailed(true);
      return router.refresh();
    }
    router.push("/");
  }
  const about = (type: FormEvent["type"], item: string): FormEvent => ({
    type, name: customer.name, item, amountPaise: null, on: indiaToday(), dueOn: null, category: null, method: null });

  return (
    <Shell page="customers" title={customer.name}>
      {customer.note && <p className="small">{customer.note}</p>}
      {customer.aliases.length > 0 && <p className="small">{say("otherNames", { names: customer.aliases.join(", ") })}</p>}
      <section className="card total">
        <h2>{say("owes")}</h2>
        <p className="amount">{formatRupees(customer.duePaise)}</p>
        <dl className="facts">
          <dt>{say("totalOrdered")}</dt>
          <dd>{formatRupees(customer.orderedPaise)}</dd>
          <dt>{say("r_received")}</dt>
          <dd>{formatRupees(customer.receivedPaise)}</dd>
          {customer.refundPaise > 0 && (
            <>
              <dt>{say("r_refunds")}</dt>
              <dd>{formatRupees(customer.refundPaise)}</dd>
            </>
          )}
          {customer.advancePaise > 0 && (
            <>
              <dt>{t.unusedAdvances}</dt>
              <dd>{formatRupees(customer.advancePaise)}</dd>
            </>
          )}
        </dl>
      </section>

      {failed && (
        <p className="notice" role="alert">
          {say("saveFailed")}
        </p>
      )}
      {writing ? (
        <EventForm
          today={indiaToday()}
          busy={busy}
          name={customer.name}
          onCancel={() => setWriting(false)}
          onDone={toList}
        />
      ) : editing ? (
        <form className="card form" action={saveDetails}>
          <label htmlFor="customer-name">{say("f_customer")}</label>
          <input id="customer-name" name="name" required maxLength={80} defaultValue={customer.name} />
          <label htmlFor="customer-note">{say("f_note")}</label>
          <input id="customer-note" name="note" maxLength={80} defaultValue={customer.note ?? ""} />
          <p className="small">{say("noPhones")}</p>
          <div className="pair">
            <button className="primary" disabled={busy}>
              {say("save")}
            </button>
            <button type="button" disabled={busy} onClick={() => setEditing(false)}>
              {t.cancel}
            </button>
          </div>
        </form>
      ) : (
        <div className="pair">
          <button className="primary" onClick={() => setWriting(true)}>
            {say("formTitle")}
          </button>
          <button onClick={() => setEditing(true)}>{say("editCustomer")}</button>
        </div>
      )}

      <section className="stack">
        <h2>{say("orders")}</h2>
        {customer.orders.length === 0 && <p>{say("noOrders")}</p>}
        <ul className="owed orders">
          {customer.orders.map((order) => (
            <li key={order.id}>
              <span>
                <strong>{order.item}</strong>
                <span className="small line">{showDay(order.orderedOn, language)}</span>
                <span className="small line">{say(`status_${order.status}`)}</span>
                {order.dueOn && order.status === "open" && <span className="small line">{say("dueWord", { day: showDay(order.dueOn, language) })}</span>}
              </span>
              <span className="owes">
                <strong>{formatRupees(order.totalPaise)}</strong>
                {order.status !== "cancelled" && (
                  <span className="small">{order.balancePaise > 0 ? say("stillDue", { amount: formatRupees(order.balancePaise) }) : say("paidUp")}</span>
                )}
              </span>
              {order.status === "open" && (
                <span className="event-actions">
                  <button className="quiet" disabled={busy} aria-label={`${say("kind_order_done")}: ${order.item}`} onClick={() => toList(about("order_done", order.item))}>
                    {say("kind_order_done")}
                  </button>
                  <button className="quiet" disabled={busy} aria-label={`${say("kind_order_cancel")}: ${order.item}`} onClick={() => toList(about("order_cancel", order.item))}>
                    {say("kind_order_cancel")}
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>

      {history ? (
        <>
          <Entries title={say("payments")} empty={t.noEntries} entries={history.entries} onChanged={() => router.refresh()} />
          {history.more && (
            <Link className="button" href={`/history?customer=${customer.id}`} prefetch={false}>
              {say("seeAll")}
            </Link>
          )}
        </>
      ) : (
        <p className="notice" role="alert">
          {t.entriesFailed}
        </p>
      )}
      <section className="stack">
        <h2>{say("statement")}</h2>
        <Download address={`/api/reports/download?file=customer&customer=${customer.id}`} label="downloadPdf" />
        <Download address={`/api/reports/download?file=customer&as=csv&customer=${customer.id}`} label="downloadCsv" />
      </section>
    </Shell>
  );
}
