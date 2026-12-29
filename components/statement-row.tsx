"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type ReactNode } from "react";
import { showDay, showTime } from "@/lib/dates";
import { CATEGORIES } from "@/lib/events";
import type { Candidate } from "@/lib/matching";
import { formatRupees } from "@/lib/money";
import { inRupees, plainNumber, readAmount } from "@/lib/read-amount";
import { readQuantity } from "@/lib/catalogue";
import type { BankRow, RowContext, RowState } from "@/lib/records";
import type { RowForm } from "@/lib/row-choice";
import { post } from "@/lib/turn-client";
import type { WordKey } from "@/lib/words";
import { useLanguage } from "./language";
import { Shell } from "./shell";
import { stateWord } from "./statements";

type Props = { row: BankRow; candidates: Candidate[]; customers: RowContext["customers"]; orders: RowContext["orders"]; catalogue: RowContext["catalogue"]; history: RowContext["history"] };
const PROBLEMS: Record<string, WordKey> = {
  need_customer: "f_needName", need_item: "q_item", need_order: "rowNeedOrder", name_known: "rowNameKnown", rest: "rowRest", gone: "listChanged", bad_amount: "f_badAmount",
  already: "listChanged", entry_taken: "rowTaken", bad_match: "rowBadMatch", refused: "rowBadMatch", take_back_first: "rowTakeBack" };
const DID: Record<string, WordKey> = { match_accepted: "h_matched", row_recorded: "h_recorded", match_undone: "h_undone", match_rejected: "h_rejected", row_decided: "h_decided" };

/** One movement of money. It asks what it was, shows what could fit and why, and never decides by itself. */
export function StatementRowPage({ row, candidates, customers, orders, catalogue, history }: Props) {
  const { language, say, t } = useLanguage();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<WordKey | null>(null);
  const [done, setDone] = useState<RowState | "rejected" | null>(null);
  const [form, setForm] = useState<RowForm["kind"] | null>(null);
  const [all, setAll] = useState(false);
  const incoming = row.direction === "in";
  const decided = !["open", "later", "unknown"].includes(row.state);

  async function send(wish: object, then: RowState | "rejected") {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const reply = await post(`/api/statements/rows/${row.id}`, { ...wish, language });
    setBusy(false);
    if (reply?.ok) {
      setDone(then);
      setForm(null);
    } else setProblem(reply ? (PROBLEMS[String(reply.body.problem ?? reply.body.result)] ?? "saveFailed") : "noAnswer");
    router.refresh();
  }
  const set = (state: RowState) => send({ do: "set", state }, state);
  const shown = all ? candidates : candidates.slice(0, 3);
  const kinds: RowForm["kind"][] = incoming ? ["sale", "order_payment", "advance", "income"] : ["expense", "refund"];

  return (
    <Shell page="statements" title={say(incoming ? "moneyIn" : "moneyOut")}>
      <Link href="/statements" prefetch={false}>
        ← {say("statements")}
      </Link>
      <section className="card bank-row" data-direction={row.direction}>
        <p className="person">{row.counterparty || say("nobodyNamed")}</p>
        <p className="amount">{formatRupees(row.amountPaise)}</p>
        <dl className="facts">
          <dt>{say("f_date")}</dt>
          <dd>{showDay(row.on, language)}</dd>
          <dt>{say("col_reference")}</dt>
          <dd>{row.reference ?? say("notThere")}</dd>
          {row.description && (
            <>
              <dt>{say("col_description")}</dt>
              <dd>{row.description}</dd>
            </>
          )}
          <dt>{say("fromFile")}</dt>
          <dd>
            {row.fileName}, {say("lineN", { n: row.line })}
          </dd>
        </dl>
        <span className="tag" data-state={row.state}>
          {say(stateWord(row.state))}
        </span>
      </section>
      {done && (
        <output className="card">
          ✓ {say(done === "rejected" ? "rowRejected" : done === "business" ? "rowCounted" : ["personal", "household", "excluded"].includes(done) ? "rowPrivate" : "rowWaits")}
        </output>
      )}
      {problem && (
        <p className="notice" role="alert">
          {say(problem)}
        </p>
      )}

      {row.entry ? (
        <section className="card">
          <h2>{say(row.entry.how === "link" ? "matchedWith" : "becameEntry")}</h2>
          <p className="person">{[say(`kind_${row.entry.kind}`), row.entry.customerName, row.entry.item].filter(Boolean).join(", ")}</p>
          <Link className="button" href={`/history/${row.entry.turnId}`} prefetch={false}>
            {say("details")}
          </Link>
          {row.entry.how === "link" ? (
            <button disabled={busy} onClick={() => set("open")}>
              {say("undoMatch")}
            </button>
          ) : (
            <p className="small">{say("rowTakeBack")}</p>
          )}
        </section>
      ) : decided ? (
        <section className="card">
          <p>{say("rowPrivate")}</p>
          <button disabled={busy} onClick={() => set("open")}>
            {say("decideAgain")}
          </button>
        </section>
      ) : (
        <>
          <p className="ask">
            {row.counterparty
              ? say(incoming ? "whatIn" : "whatOut", { amount: formatRupees(row.amountPaise), name: row.counterparty })
              : say(incoming ? "whatInUnknown" : "whatOutUnknown", { amount: formatRupees(row.amountPaise) })}
          </p>
          {candidates.length > 0 && (
            <section className="stack">
              <h2>{say("couldBe")}</h2>
              <p className="small">{say("couldBeHelp")}</p>
              <ul className="events">
                {shown.map((one) => (
                  <Suggestion key={one.key} one={one} customers={customers} busy={busy} onAccept={(more) => send({ do: "accept", key: one.key, ...more }, "business")} onReject={() => send({ do: "reject", key: one.key }, "rejected")} />
                ))}
              </ul>
              {candidates.length > shown.length && <button onClick={() => setAll(true)}>{say("moreSuggestions", { n: candidates.length - shown.length })}</button>}
            </section>
          )}
          <section className="stack">
            <h2>{say("itWasBusiness")}</h2>
            <div className="chips pick">
              {kinds.map((kind) => (
                <button key={kind} aria-pressed={form === kind} disabled={busy} onClick={() => setForm(form === kind ? null : kind)}>
                  {say(`rk_${kind}`)}
                </button>
              ))}
            </div>
            {form && <Details key={form} kind={form} row={row} customers={customers} orders={orders} catalogue={catalogue} busy={busy} onDone={(wish) => send({ do: "record", ...wish }, "business")} />}
          </section>
          <section className="stack">
            <h2>{say("itWasNot")}</h2>
            <div className="pair">
              <button disabled={busy} onClick={() => set("personal")}>{say("st_personal")}</button>
              <button disabled={busy} onClick={() => set("household")}>{say("st_household")}</button>
            </div>
            <button disabled={busy} onClick={() => set("excluded")}>{say("doExclude")}</button>
          </section>
          <section className="stack">
            <h2>{say("notSureYet")}</h2>
            <div className="pair">
              <button disabled={busy} onClick={() => set("unknown")}>{say("doUnknown")}</button>
              <button disabled={busy} onClick={() => set("later")}>{say("doLater")}</button>
            </div>
          </section>
        </>
      )}
      {busy && <p className="small">{t.working}</p>}
      {history.length > 0 && (
        <details>
          <summary>{say("whatDecided")}</summary>
          <ol className="log">
            {history.map((line) => (
              <li key={`${line.at} ${line.action}`}>
                {DID[line.action] && say(DID[line.action]!)}
                {line.action === "row_decided" && line.state && `: ${say(stateWord(line.state as RowState))}`}
                <span className="small line">{showTime(line.at, language)}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </Shell>
  );
}

function Suggestion({ one, customers, busy, onAccept, onReject }: { one: Candidate; customers: Props["customers"]; busy: boolean; onAccept: (more: { rest: boolean; customerId: string | null; newName: string | null }) => void; onReject: () => void }) {
  const { language, say } = useLanguage();
  const [who, setWho] = useState(false);
  const rest = one.restPaise ?? 0;
  const title = {
    entry: () => say("s_entry", { kind: say(`kind_${one.kind ?? "payment"}`) }),
    order: () => say("s_order", { item: one.item ?? "" }),
    advance: () => say("s_advance"),
    sale: () => (one.milli && one.milli > 1000 ? `${one.milli / 1000} × ${one.item}` : (one.item ?? "")),
    refund_order: () => say("s_refund", { item: one.item ?? "" }),
  }[one.what]();
  return (
    <li className="card event" data-kind={one.what === "sale" || one.what === "order" ? "order" : "payment"}>
      <p className="strength" data-strength={one.strength}>
        {say(`fit_${one.strength}`)}
      </p>
      <p className="person">{one.customer?.label ?? title}</p>
      {one.customer && <p>{title}{one.what === "entry" && one.item ? `, ${one.item}` : ""}</p>}
      {one.on && <p className="small">{showDay(one.on, language)}</p>}
      {one.balancePaise !== undefined && <p className="small">{say("s_balance", { amount: formatRupees(one.balancePaise) })}</p>}
      <ul className="reasons">
        {one.reasons.map((reason) => (
          <li key={reason} data-good="true">{say(`why_${reason}`)}</li>
        ))}
        {one.doubts.map((doubt) => (
          <li key={doubt}>{say(`but_${doubt}`)}</li>
        ))}
      </ul>
      {rest > 0 && <p>{say("asCredit", { amount: formatRupees(rest) })}</p>}
      {who ? (
        <Who customers={customers} busy={busy} onDone={(person) => onAccept({ rest: rest > 0, ...person })} />
      ) : (
        <div className="pair">
          <button className="primary" disabled={busy} onClick={() => (one.what === "sale" && !one.customer ? setWho(true) : onAccept({ rest: rest > 0, customerId: null, newName: null }))}>
            {say("s_yes")}
          </button>
          <button disabled={busy} onClick={onReject}>
            {say("s_no")}
          </button>
        </div>
      )}
    </li>
  );
}

type Person = { customerId: string | null; newName: string | null };
function Who({ customers, busy, onDone }: { customers: Props["customers"]; busy: boolean; onDone: (person: Person) => void }) {
  const { say } = useLanguage();
  const [person, setPerson] = useState<Person>({ customerId: null, newName: null });
  return (
    <div className="form">
      <Customers customers={customers} person={person} onChange={setPerson} />
      <button className="primary" disabled={busy || (!person.customerId && !person.newName)} onClick={() => onDone(person)}>
        {say("save")}
      </button>
    </div>
  );
}
function Customers({ customers, person, onChange, known }: { customers: Props["customers"]; person: Person; onChange: (person: Person) => void; known?: boolean }) {
  const { say } = useLanguage();
  const id = useId();
  const [adding, setAdding] = useState(customers.length === 0 && !known);
  return (
    <>
      <label htmlFor={`${id}who`}>{say("f_customer")}</label>
      <select
        id={`${id}who`}
        value={adding ? "new" : (person.customerId ?? "")}
        onChange={(change) => {
          const { value } = change.target;
          setAdding(value === "new");
          onChange({ customerId: value && value !== "new" ? value : null, newName: null });
        }}
      >
        <option value="">{say("chooseOne")}</option>
        {customers.map((one) => (
          <option key={one.id} value={one.id}>
            {one.note ? `${one.name}, ${one.note}` : one.name}
          </option>
        ))}
        {!known && <option value="new">{say("someoneNew")}</option>}
      </select>
      {adding && (
        <>
          <label htmlFor={`${id}new`}>{say("newName")}</label>
          <input id={`${id}new`} maxLength={80} autoComplete="off" value={person.newName ?? ""} onChange={(change) => onChange({ customerId: null, newName: change.target.value || null })} />
        </>
      )}
    </>
  );
}

/** The few things that are still missing for one kind of business entry. Amount and day are those of the statement. */
function Details({ kind, row, customers, orders, catalogue, busy, onDone }: { kind: RowForm["kind"]; row: BankRow; customers: Props["customers"]; orders: Props["orders"]; catalogue: Props["catalogue"]; busy: boolean; onDone: (form: RowForm) => void }) {
  const { say, t } = useLanguage();
  const id = useId();
  const [person, setPerson] = useState<Person>({ customerId: null, newName: null });
  const [problem, setProblem] = useState<WordKey | null>(null);
  const [rest, setRest] = useState(false);
  const [listedId, setListedId] = useState("");
  const [item, setItem] = useState("");
  const [price, setPrice] = useState("");
  const [quantity, setQuantity] = useState("");
  const [orderId, setOrderId] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("materials");
  const needsPerson = kind !== "income" && kind !== "expense";
  const hers = orders.filter((order) => order.customerId === person.customerId);
  const order = hers.find((one) => one.id === orderId);
  const full = kind === "sale" ? readAmount(price) : kind === "order_payment" ? (order?.balancePaise ?? null) : null;
  const left = full !== null ? row.amountPaise - full : 0;

  function submit() {
    if (needsPerson && !person.customerId && !person.newName?.trim()) return setProblem("f_needName");
    if (kind === "order_payment" && !orderId) return setProblem("rowNeedOrder");
    if ((kind === "sale" || kind === "income" || (kind === "expense" && category === "other")) && !item.trim()) return setProblem("q_item");
    if (kind === "sale" && price.trim() && full === null) return setProblem("f_badAmount");
    const milli = quantity.trim() ? readQuantity(plainNumber(quantity)) : null;
    if (quantity.trim() && milli === null) return setProblem("f_badQuantity");
    if (left > 0 && !rest) return setProblem("rowRest");
    setProblem(null);
    onDone({ kind, customerId: person.customerId, newName: person.newName?.trim() || null, orderId: orderId || null, item: item.trim() || null, listedId: listedId || null, quantityMilli: milli, pricePaise: full && kind === "sale" ? full : null, category: kind === "expense" ? category : null, rest });
  }

  const field = (name: string, text: WordKey, value: string, onChange: (value: string) => void, more: { decimal?: boolean; list?: string } = {}): ReactNode => (
    <div>
      <label htmlFor={`${id}${name}`}>{say(text)}</label>
      <input id={`${id}${name}`} maxLength={80} autoComplete="off" value={value} list={more.list} inputMode={more.decimal ? "decimal" : undefined} onChange={(change) => onChange(change.target.value)} />
    </div>
  );
  return (
    <form
      className="card form"
      aria-label={say(`rk_${kind}`)}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {needsPerson && <Customers customers={customers} person={person} onChange={(next) => { setPerson(next); setOrderId(""); }} known={kind === "order_payment" || kind === "refund"} />}
      {(kind === "order_payment" || kind === "refund") && person.customerId && (
        <>
          <label htmlFor={`${id}order`}>{say("whichOrder")}</label>
          <select id={`${id}order`} value={orderId} onChange={(change) => setOrderId(change.target.value)}>
            <option value="">{say(kind === "refund" ? "fromAdvance" : hers.length ? "chooseOne" : "noOrders")}</option>
            {hers.map((one) => (
              <option key={one.id} value={one.id}>
                {kind === "refund" ? one.item : say("c_order", { item: one.item, amount: formatRupees(one.balancePaise) })}
              </option>
            ))}
          </select>
        </>
      )}
      {kind === "sale" && catalogue.length > 0 && (
        <>
          <label htmlFor={`${id}listed`}>{say("fromList")}</label>
          <select
            id={`${id}listed`}
            value={listedId}
            onChange={(change) => {
              const one = catalogue.find((listed) => listed.id === change.target.value);
              setListedId(change.target.value);
              setItem(one?.name ?? "");
              setPrice(inRupees(one?.pricePaise ?? null));
            }}
          >
            <option value="">{say("notOnList")}</option>
            {catalogue.map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}
                {one.pricePaise !== null && `, ${formatRupees(one.pricePaise)}`}
              </option>
            ))}
          </select>
        </>
      )}
      {kind === "expense" && (
        <>
          <label htmlFor={`${id}category`}>{say("f_category")}</label>
          <select id={`${id}category`} value={category} onChange={(change) => setCategory(change.target.value as typeof category)}>
            {CATEGORIES.map((one) => (
              <option key={one} value={one}>
                {say(`cat_${one}`)}
              </option>
            ))}
          </select>
        </>
      )}
      {(kind === "sale" || kind === "income" || kind === "expense") && field("item", "f_item", item, (value) => { setItem(value); setListedId(""); })}
      {kind === "sale" && (
        <div className="pair">
          {field("quantity", "f_quantity", quantity, setQuantity, { decimal: true })}
          {field("price", "fullPrice", price, setPrice, { decimal: true })}
        </div>
      )}
      {left < 0 && <p className="small">{say("stillDue", { amount: formatRupees(-left) })}</p>}
      {left > 0 && (
        <label className="agree">
          <input type="checkbox" checked={rest} onChange={(change) => setRest(change.target.checked)} />
          {say("asCredit", { amount: formatRupees(left) })}
        </label>
      )}
      {problem && (
        <p className="notice" role="alert">
          {say(problem)}
        </p>
      )}
      <button className="primary" disabled={busy}>
        {busy ? t.working : say("addToBusiness")}
      </button>
    </form>
  );
}
