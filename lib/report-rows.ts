import type { Report } from "./book";
import { showDay } from "./dates";
import type { Language } from "./languages";
import type { Say, WordKey } from "./words";

export type Row = { name: WordKey; paise?: number; count?: number; help?: string; strong?: boolean };

export const moneyLeft = (report: Report) => report.receivedPaise + report.incomePaise - report.expensePaise - report.refundPaise;

/** The same lines on the page, in the PDF and in the spreadsheet. */
export function reportRows(report: Report, say: Say, language: Language): Row[] {
  return [
    { name: "r_received", paise: report.receivedPaise, help: say("r_receivedHelp", { n: report.paymentCount }), strong: true },
    { name: "r_orders", paise: report.orderValuePaise, help: say("r_ordersHelp", { n: report.orderCount }), strong: true },
    { name: "r_due", paise: report.duePaise, help: say("r_dueHelp", { day: showDay(report.to, language) }), strong: true },
    { name: "r_expenses", paise: report.expensePaise, help: say("r_expensesHelp", { n: report.expenseCount }), strong: true },
    { name: "r_refunds", paise: report.refundPaise },
    { name: "r_income", paise: report.incomePaise },
    { name: "r_left", paise: moneyLeft(report), help: say("r_leftHelp") },
    { name: "r_full", count: report.fullCount },
    { name: "r_partial", count: report.partialCount },
    { name: "r_advance", count: report.advanceCount },
    { name: "r_done", count: report.doneCount },
    { name: "r_cancelled", count: report.cancelledCount },
    { name: "r_reversed", count: report.reversedCount },
    { name: "r_entries", count: report.entryCount },
  ];
}
