"use client";

import Link from "next/link";
import type { CustomerList } from "@/lib/book";
import { formatRupees } from "@/lib/money";
import { useLanguage } from "./language";
import { Shell } from "./shell";

export function Customers({ search, offset, list }: { search: string; offset: number; list: CustomerList | null }) {
  const { say } = useLanguage();
  const next = list ? offset + list.customers.length : 0;
  const to = (skip: number) => `/customers?${new URLSearchParams({ ...(search && { q: search }), ...(skip > 0 && { skip: String(skip) }) })}`;
  return (
    <Shell page="customers" title={say("customers")}>
      <search>
        <form className="search" action="/customers">
        <input type="search" name="q" aria-label={say("searchCustomers")} placeholder={say("searchCustomers")} defaultValue={search} maxLength={80} />
        <button className="primary">{say("search")}</button>
        </form>
      </search>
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
