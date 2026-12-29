"use client";

import { useId, useState } from "react";
import type { BookEvent } from "@/lib/batch-types";
import { addDays } from "@/lib/dates";
import { CATEGORIES, METHODS, type EventKind } from "@/lib/events";
import { inRupees, plainNumber, readAmount } from "@/lib/read-amount";
import { readQuantity, showQuantity } from "@/lib/catalogue";
import type { FormEvent } from "@/lib/turn-client";
import { useLanguage } from "./language";

const KINDS: EventKind[] = ["payment", "order", "expense", "refund", "income", "use_advance", "order_change", "order_done", "order_cancel", "customer"];
const WITHOUT_AMOUNT = new Set<EventKind>(["customer", "order_done", "order_cancel"]);
const WITHOUT_CUSTOMER = new Set<EventKind>(["expense", "income"]);

/** Writes or corrects one entry by hand. No AI is involved, so this always works. */
export function EventForm(props: { today: string; event?: BookEvent; name?: string; busy: boolean; onDone: (event: FormEvent, advancePaise: number | null) => void; onCancel: () => void }) {
  const { say, t } = useLanguage();
  const { event, today } = props;
  const id = useId();
  const [type, setType] = useState<EventKind>(event?.type ?? "payment");
  const [name, setName] = useState(event?.name ?? props.name ?? "");
  const [item, setItem] = useState(event?.item ?? "");
  const [amount, setAmount] = useState(inRupees(event?.amountPaise ?? null));
  const [quantity, setQuantity] = useState(event?.quantityMilli ? showQuantity(event.quantityMilli) : "");
  const [advance, setAdvance] = useState("");
  const [on, setOn] = useState(event ? (event.on ?? "") : today);
  const [due, setDue] = useState(event?.dueOn ?? "");
  const [category, setCategory] = useState(event?.category ?? "materials");
  const [method, setMethod] = useState(event?.method ?? "");
  const [problem, setProblem] = useState<"f_badAmount" | "f_badQuantity" | "f_needName" | "q_item" | "q_day" | null>(null);

  const needsAmount = !WITHOUT_AMOUNT.has(type) && type !== "use_advance";
  const needsName = !WITHOUT_CUSTOMER.has(type);
  const moneyMoved = type === "payment" || type === "expense" || type === "refund" || type === "income";

  function submit() {
    const paise = WITHOUT_AMOUNT.has(type) || !amount.trim() ? null : readAmount(amount);
    const early = type === "order" && advance.trim() ? readAmount(advance) : null;
    const milli = type === "order" && quantity.trim() ? readQuantity(plainNumber(quantity)) : null;
    if (type === "order" && quantity.trim() && milli === null) return setProblem("f_badQuantity");
    if (needsName && !name.trim()) return setProblem("f_needName");
    if ((type === "order" || (type === "expense" && category === "other")) && !item.trim()) return setProblem("q_item");
    if ((paise === null && ((needsAmount && type !== "order") || amount.trim())) || (type === "order" && advance.trim() && early === null)) return setProblem("f_badAmount");
    if (!on) return setProblem("q_day");
    setProblem(null);
    props.onDone(
      {
        type, on, amountPaise: paise, name: needsName ? name.trim() : null, item: type === "customer" ? null : item.trim() || null,
        dueOn: type === "order" && due ? due : null, category: type === "expense" ? category : null,
        ...(type === "order" && { quantityMilli: milli }),
        method: moneyMoved && method ? (method as (typeof METHODS)[number]) : null,
      },
      early,
    );
  }

  return (
    <form
      className="card form"
      aria-label={say("formTitle")}
      onSubmit={(submitted) => {
        submitted.preventDefault();
        submit();
      }}
    >
      <label htmlFor={`${id}type`}>{say("f_type")}</label>
      <select id={`${id}type`} value={type} onChange={(change) => setType(change.target.value as EventKind)}>
        {KINDS.map((kind) => (
          <option key={kind} value={kind}>
            {say(`kind_${kind}`)}
          </option>
        ))}
      </select>
      {needsName && (
        <>
          <label htmlFor={`${id}name`}>{say("f_customer")}</label>
          <input id={`${id}name`} maxLength={80} autoComplete="off" value={name} onChange={(change) => setName(change.target.value)} />
        </>
      )}
      {type === "expense" && (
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
      {type !== "customer" && (
        <>
          <label htmlFor={`${id}item`}>{say("f_item")}</label>
          <input id={`${id}item`} maxLength={80} autoComplete="off" value={item} onChange={(change) => setItem(change.target.value)} />
        </>
      )}
      {type === "order" && (
        <>
          <label htmlFor={`${id}quantity`}>{say("f_quantity")}</label>
          <input id={`${id}quantity`} inputMode="decimal" autoComplete="off" maxLength={9} value={quantity} onChange={(change) => setQuantity(change.target.value)} />
        </>
      )}
      {!WITHOUT_AMOUNT.has(type) && (
        <>
          <label htmlFor={`${id}amount`}>{say(type === "order" || type === "order_change" ? "f_price" : "f_amount")}</label>
          <input id={`${id}amount`} inputMode="decimal" autoComplete="off" maxLength={14} value={amount} onChange={(change) => setAmount(change.target.value)} />
        </>
      )}
      {type === "order" && !event && (
        <>
          <label htmlFor={`${id}advance`}>{say("f_advance")}</label>
          <input id={`${id}advance`} inputMode="decimal" autoComplete="off" maxLength={14} value={advance} onChange={(change) => setAdvance(change.target.value)} />
        </>
      )}
      {moneyMoved && (
        <>
          <label htmlFor={`${id}method`}>{say("f_method")}</label>
          <select id={`${id}method`} value={method} onChange={(change) => setMethod(change.target.value)}>
            <option value="">{say("f_notSaid")}</option>
            {METHODS.map((one) => (
              <option key={one} value={one}>
                {say(`method_${one}`)}
              </option>
            ))}
          </select>
        </>
      )}
      <label htmlFor={`${id}on`}>{say("f_date")}</label>
      <input id={`${id}on`} type="date" max={today} min={addDays(today, -3650)} value={on} onChange={(change) => setOn(change.target.value)} />
      {type === "order" && (
        <>
          <label htmlFor={`${id}due`}>{say("f_due")}</label>
          <input id={`${id}due`} type="date" min={addDays(today, -3650)} max={addDays(today, 730)} value={due} onChange={(change) => setDue(change.target.value)} />
        </>
      )}
      {problem && (
        <p className="notice" role="alert">
          {say(problem)}
        </p>
      )}
      <div className="pair">
        <button className="primary" disabled={props.busy}>
          {say(event ? "save" : "f_check")}
        </button>
        <button type="button" disabled={props.busy} onClick={props.onCancel}>
          {t.cancel}
        </button>
      </div>
    </form>
  );
}
