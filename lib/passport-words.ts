import { BUSINESS_TYPES } from "./catalogue";
import { showDay } from "./dates";
import type { Language } from "./languages";
import { formatRupees } from "./money";
import type { PassportPayload } from "./passport-doc";
import type { Say } from "./words";

export type Shown = { name: string; value: string; help?: string };
const LEVELS = ["self_reported", "document_supported", "reconciled", "shg_attested"] as const;

/** The claims of a passport in words, the same on the page, in the PDF and for whoever checks it. */
export function claimRows({ claims }: PassportPayload, say: Say, language: Language): Shown[] {
  const { identity, activity, sales, received, spending, outstanding, products } = claims;
  const type = BUSINESS_TYPES.find((one) => one === identity?.businessType);
  const money = (paise: number) => (paise < 0 ? `−${formatRupees(-paise)}` : formatRupees(paise));
  return [
    ...(type ? [{ name: say("businessType"), value: say(`type_${type}`) }] : []),
    ...(identity?.homeBased ? [{ name: say("homeBased"), value: say("yes") }] : []),
    ...(activity ? [
      { name: say("activeSince"), value: activity.firstOn ? showDay(activity.firstOn, language) : "–" },
      { name: say("activeMonths"), value: String(activity.activeMonths) }, { name: say("activeDays"), value: String(activity.activeDays) },
      { name: say("customersServed"), value: String(activity.customers) }, { name: say("returning"), value: String(activity.returningCustomers) },
    ] : []),
    ...(sales ? [
      { name: say("a_sales"), value: money(sales.salesPaise), help: say("a_salesHelp", { n: sales.orders }) },
      ...(sales.averageOrderPaise === null ? [] : [{ name: say("a_average"), value: money(sales.averageOrderPaise) }]),
    ] : []),
    ...(received ? [
      { name: say("r_received"), value: money(received.receivedPaise), help: say("r_receivedHelp", { n: received.payments }) },
      { name: say("a_cash"), value: money(received.cashPaise) }, { name: say("a_digital"), value: money(received.digitalPaise) },
      ...(received.notSaidPaise > 0 ? [{ name: say("a_notSaid"), value: money(received.notSaidPaise) }] : []),
    ] : []),
    ...(spending ? [
      { name: say("r_expenses"), value: money(spending.expensePaise) },
      ...(spending.refundPaise > 0 ? [{ name: say("r_refunds"), value: money(spending.refundPaise) }] : []),
      ...(spending.otherIncomePaise > 0 ? [{ name: say("r_income"), value: money(spending.otherIncomePaise) }] : []),
      ...(spending.operatingSurplusPaise === undefined ? [] : [{ name: say("r_left"), value: money(spending.operatingSurplusPaise), help: say("r_leftHelp") }]),
    ] : []),
    ...(outstanding ? [{ name: say("r_due"), value: money(outstanding.duePaise) }] : []),
    ...(products ?? []).map((one) => ({ name: one.name, value: money(one.salesPaise), help: say("ordersN", { n: one.orders }) })),
  ];
}

export function provenanceRows({ provenance }: PassportPayload, say: Say): Shown[] {
  const { entries, receivedPaise, reviews, undecided } = provenance;
  return [
    ...LEVELS.map((level) => ({ name: say(`proof_${level}`), value: say("entriesN", { n: entries[level] }), ...(receivedPaise && { help: say("v_ofReceived", { amount: formatRupees(receivedPaise[level]) }) }) })),
    ...(reviews.clarify + reviews.disputed > 0 ? [{ name: say("v_questioned"), value: say("entriesN", { n: reviews.clarify + reviews.disputed }) }] : []),
    ...(undecided !== undefined ? [{ name: say("undecidedSummary"), value: `${say("entriesN", { n: undecided.count })} · ${formatRupees(undecided.amountPaise)}`, help: say("undecidedSummaryHelp") }] : []),
  ];
}
