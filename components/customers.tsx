"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CustomerList } from "@/lib/book";
import { formatRupees } from "@/lib/money";
import { sendBatch, type FormEvent } from "@/lib/turn-client";
import { EventForm } from "./event-form";
import { useLanguage } from "./language";
import { Shell } from "./shell";

type Props = { search: string; offset: number; list: CustomerList | null; today: string; batch: { id: string; version: number } | null };

export function Customers({ search, offset, list, today, batch }: Props) {
  const { language, say } = useLanguage();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const next = list ? offset + list.customers.length : 0;
  const to = (skip: number) => `/customers?${new URLSearchParams({ ...(search && { q: search }), ...(skip > 0 && { skip: String(skip) }) })}`;

  /** Adds to the review list on Talk so nothing is saved without explicit confirmation. */
  async function toList(event: FormEvent, advancePaise: number | null = null) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const reply = await sendBatch({ action: "add", batch, event, advancePaise, customerId: null }, language);
    setBusy(false);
    if ("error" in reply || reply.state !== "batch") {
      setFailed(true);
      return router.refresh();
    }
    router.push("/");
  }

  return (
    <Shell page="customers" title={say("customers")}>
      <search>
        <form className="search" action="/customers">
        <input type="search" name="q" aria-label={say("searchCustomers")} placeholder={say("searchCustomers")} defaultValue={search} maxLength={80} />
        <button className="primary">{say("search")}</button>
        </form>
      </search>
      {failed && (
        <p className="notice" role="alert">
          {say("saveFailed")}
        </p>
      )}
      {adding ? (
        <EventForm
          today={today}
          busy={busy}
          event={{ type: "customer", name: null, latin: null, item: null, amountPaise: null, isAdvance: false, on: today, dueOn: null, category: null, method: null, purpose: "business", quantityMilli: null }}
          onCancel={() => setAdding(false)}
          onDone={toList}
        />
      ) : (
        <button className="primary" data-tour="add-customer" onClick={() => setAdding(true)}>
          {say("addCustomer")}
        </button>
      )}
      {!list && (
        <p className="notice" role="alert">
          {say("loadFailed")}
        </p>
      )}
      {list?.customers.length === 0 && <p className="start-here">{say(search ? "noMatch" : "noCustomers")}</p>}
      <ul className="owed people">
        {list?.customers.map((customer) => (
          <li key={customer.id}>
            <Link href={`/customers/${customer.id}`} prefetch={false}>
              <strong>{customer.name}</strong>
              {customer.note && <span className="small"> {customer.note}</span>}
              {customer.openOrders > 0 && <span className="small line">{say("openOrders", { n: customer.openOrders })}</span>}
            </Link>
            <span className="owes">
              {customer.duePaise > 0 ? <strong>{say("stillDue", { amount: formatRupees(customer.duePaise) })}</strong> : <span className="small">{say("owesNothing")}</span>}
              {customer.advancePaise > 0 && <span className="small">{say("hasAdvance", { amount: formatRupees(customer.advancePaise) })}</span>}
            </span>
          </li>
        ))}
      </ul>
      {list && (offset > 0 || next < list.count) && (
        <nav className="pair" aria-label={say("customers")}>
          {offset > 0 ? (
            <Link className="button" href={to(0)} prefetch={false}>
              {say("back")}
            </Link>
          ) : (
            <span />
          )}
          {next < list.count && (
            <Link className="button" href={to(next)} prefetch={false}>
              {say("later")}
            </Link>
          )}
        </nav>
      )}
    </Shell>
  );
}
