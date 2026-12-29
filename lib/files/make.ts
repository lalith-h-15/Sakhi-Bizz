import "server-only";
import { entryHistory, type CustomerDetail, type HistoryFilter, type Passport, type Profile, type Receipt, type Report } from "../book";
import { indiaToday, showDay, showTime } from "../dates";
import type { Language } from "../languages";
import { formatRupees } from "../money";
import { STRINGS } from "../strings";
import type { Entry } from "../turn-types";
import { reportRows, type Row } from "../report-rows";
import { words, type Say, type WordKey } from "../words";
import { csv, plainRupees } from "./csv";
import { CONTENT_WIDTH, Pdf, type Column } from "./pdf";

// Turns records the database gave for the signed-in user into files. No amount is worked out here.

const owner = ({ ownerName, businessName }: Profile) => [businessName, ownerName].filter((name): name is string => !!name);
const oneOrMore = ({ from, to }: { from: string; to: string }, language: Language) =>
  from === to ? showDay(from, language, "long") : `${showDay(from, language)} – ${showDay(to, language)}`;

const shown = (row: Row) => (row.paise === undefined ? String(row.count) : formatRupees(row.paise));

function finish(pdf: Pdf, say: Say, note: WordKey, now: Date, language: Language) {
  return pdf.finish(`${say("madeOn", { day: showTime(now.toISOString(), language) })}. ${say(note)}`, (n, total) => say("page", { n, total }));
}

function reportTables(pdf: Pdf, report: Report, say: Say, language: Language, withNames: boolean) {
  const money = (title: string, width: number): Column => ({ title, width, align: "right" });
  if (report.expenses.length > 0) {
    pdf.heading(say("r_byExpense"));
    pdf.table([{ title: say("f_category"), width: CONTENT_WIDTH - 200 }, money(say("r_entries"), 80), money(say("amount"), 120)],
      report.expenses.map((line) => [say(`cat_${line.category}`), String(line.count), formatRupees(line.paise)]));
  }
  if (withNames && report.customers.length > 0) {
    pdf.heading(say("r_byCustomer"));
    pdf.table([{ title: say("col_customer"), width: CONTENT_WIDTH - 340 }, money(say("r_orders"), 90), money(say("r_received"), 90), money(say("r_refunds"), 80), money(say("owes"), 80)],
      report.customers.map((one) => [one.note ? `${one.name}, ${one.note}` : one.name, formatRupees(one.orderedPaise), formatRupees(one.receivedPaise), formatRupees(one.refundPaise), formatRupees(one.duePaise)]));
  }
  if (report.from !== report.to && report.days.length > 0) {
    pdf.heading(say("r_byDay"));
    pdf.table([{ title: say("f_date"), width: CONTENT_WIDTH - 300 }, money(say("r_received"), 100), money(say("r_orders"), 100), money(say("r_expenses"), 100)],
      report.days.map((one) => [showDay(one.day, language), formatRupees(one.receivedPaise), formatRupees(one.orderValuePaise), formatRupees(one.expensePaise)]));
  }
}

const isMonth = ({ from, to }: Report) => from.endsWith("-01") && from.slice(0, 7) === to.slice(0, 7) && from !== to;
const reportTitle = (report: Report): WordKey => (report.from === report.to ? "dailyReport" : isMonth(report) ? "monthlyReport" : "periodReport");

export function reportPdf(report: Report, profile: Profile, language: Language, now = new Date()): Promise<Buffer> {
  const say = words(language);
  const pdf = new Pdf();
  pdf.header(say(reportTitle(report)), [...owner(profile), oneOrMore(report, language)]);
  if (profile.practice) pdf.stamp(say("practiceFile"));
  if (report.entryCount === 0) pdf.text(say("r_empty"), { size: 12 });
  pdf.facts(reportRows(report, say, language).map((row) => ({ name: say(row.name), value: shown(row), help: row.help, strong: row.strong })));
  reportTables(pdf, report, say, language, true);
  return finish(pdf, say, "ownRecords", now, language);
}

export function reportCsv(report: Report, language: Language): string {
  const say = words(language);
  return csv([
    [say(reportTitle(report)), `${report.from} – ${report.to}`],
    ...reportRows(report, say, language).map((row) => [say(row.name), row.paise === undefined ? row.count! : signed(row.paise)]),
    [],
    [say("col_customer"), say("r_orders"), say("r_received"), say("r_refunds"), say("owes")],
    ...report.customers.map((one) => [one.note ? `${one.name}, ${one.note}` : one.name, plainRupees(one.orderedPaise), plainRupees(one.receivedPaise), plainRupees(one.refundPaise), plainRupees(one.duePaise)]),
    [],
    [say("f_date"), say("r_received"), say("r_orders"), say("r_expenses"), say("r_refunds"), say("r_income")],
    ...report.days.map((one) => [one.day, plainRupees(one.receivedPaise), plainRupees(one.orderValuePaise), plainRupees(one.expensePaise), plainRupees(one.refundPaise), plainRupees(one.incomePaise)]),
  ]);
}
const signed = (paise: number) => (paise < 0 ? -plainRupees(-paise) : plainRupees(paise));

/** Totals and proof levels only. No customer is named in what she may hand to someone else. */
export function passportPdf(passport: Passport, profile: Profile, language: Language, now = new Date()): Promise<Buffer> {
  const say = words(language);
  const { report } = passport;
  const pdf = new Pdf();
  pdf.header(say("passport"), [...owner(profile), oneOrMore(report, language)]);
  if (profile.practice) pdf.stamp(say("practiceFile"));
  pdf.text(say("passportNot"), { size: 11, weight: 700 });
  pdf.gap(6);
  pdf.facts([
    { name: say("activeSince"), value: passport.firstOn ? showDay(passport.firstOn, language) : "–" },
    { name: say("activeMonths"), value: String(passport.activeMonths) },
    { name: say("activeDays"), value: String(passport.activeDays) },
    { name: say("customersServed"), value: String(passport.customerCount) },
    { name: say("returning"), value: String(passport.returningCount) },
    ...reportRows(report, say, language).map((row) => ({ name: say(row.name), value: shown(row), help: row.help })),
  ]);
  pdf.heading(say("howSure"));
  pdf.facts((["self_reported", "document_supported", "reconciled", "shg_attested"] as const).map((level) => ({
    name: say(`proof_${level}`), value: String(passport.evidence[level]), help: say(`help_${level}`) })));
  reportTables(pdf, report, say, language, false);
  return finish(pdf, say, "ownRecords", now, language);
}

export function receiptPdf(receipt: Receipt, language: Language, now = new Date()): Promise<Buffer> {
  const say = words(language);
  const { entry, profile, number } = receipt;
  const refund = entry.kind === "refund";
  const pdf = new Pdf();
  pdf.header(say(refund ? "refundReceipt" : "receipt"), [...owner(profile), `${say("receiptNo")}: ${number}`]);
  if (profile.practice) pdf.stamp(say("practiceFile"));
  pdf.gap(6);
  pdf.text(formatRupees(entry.amountPaise), { size: 30, weight: 700 });
  pdf.gap(10);
  const left = entry.balanceBeforePaise;
  pdf.facts([
    { name: say(refund ? "givenBackTo" : "receivedFrom"), value: entry.customerNote ? `${entry.customerName}, ${entry.customerNote}` : (entry.customerName ?? "") },
    { name: say("f_date"), value: showDay(entry.on, language) },
    { name: say("forWhat"), value: entry.item ?? STRINGS[language].advance },
    ...(entry.kind === "payment" && entry.orderPaise > 0 && entry.orderPaise < entry.amountPaise
      ? [{ name: STRINGS[language].advance, value: formatRupees(entry.amountPaise - entry.orderPaise) }] : []),
    { name: say("f_method"), value: entry.method ? say(`method_${entry.method}`) : say("f_notSaid") },
    // For a saved entry "before" is what the records say now, before anything would be taken back.
    ...(left !== null && !refund ? [{ name: say("remaining"), value: left > 0 ? formatRupees(left) : say("paidUp"), help: say("r_dueHelp", { day: showDay(indiaToday(now), language) }) }] : []),
    { name: say("evidence"), value: (entry.evidence.length ? entry.evidence : (["self_reported"] as const)).map((level) => say(`proof_${level}`)).join(", ") },
  ]);
  return finish(pdf, say, "notBank", now, language);
}

const what = (say: Say, entry: Entry) => [entry.category && entry.kind === "expense" ? say(`cat_${entry.category}`) : null, entry.item].filter(Boolean).join(": ");
const status = (say: Say, language: Language, entry: Entry) => (entry.reversed ? STRINGS[language].takenBack(STRINGS[language].reasons[entry.reversed.reason]) : say("counted"));

/** All entries that fit the filter, newest first, up to a limit that keeps the file small enough for a phone. */
export async function allEntries(filter: HistoryFilter, most: number): Promise<{ entries: Entry[]; cut: boolean }> {
  const entries: Entry[] = [];
  for (;;) {
    const last = entries.at(-1);
    const page = await entryHistory({ ...filter, limit: Math.min(500, most - entries.length), ...(last && { before: { on: last.on, seq: last.seq } }) });
    entries.push(...page.entries);
    if (!page.more || page.entries.length === 0) return { entries, cut: false };
    if (entries.length >= most) return { entries, cut: true };
  }
}

function entryTable(pdf: Pdf, entries: Entry[], say: Say, language: Language, withCustomer: boolean) {
  const name = withCustomer ? 105 : 0;
  pdf.table(
    [
      { title: say("f_date"), width: 72 }, { title: say("col_type"), width: 92 }, ...(withCustomer ? [{ title: say("col_customer"), width: name }] : []),
      { title: say("forWhat"), width: CONTENT_WIDTH - 72 - 92 - name - 78 - 88 }, { title: say("amount"), width: 78, align: "right" }, { title: say("col_status"), width: 88 },
    ],
    entries.map((entry) => [
      showDay(entry.on, language), say(`kind_${entry.kind}`), ...(withCustomer ? [entry.customerName ?? ""] : []), what(say, entry),
      entry.kind === "customer" ? "" : formatRupees(entry.amountPaise), status(say, language, entry),
    ]),
  );
}

export function entriesPdf(entries: Entry[], cut: boolean, title: string, lines: string[], profile: Profile, language: Language, now = new Date()): Promise<Buffer> {
  const say = words(language);
  const pdf = new Pdf();
  pdf.header(title, [...owner(profile), ...lines]);
  if (profile.practice) pdf.stamp(say("practiceFile"));
  if (cut) pdf.text(say("cut", { n: entries.length }), { weight: 700 });
  if (entries.length === 0) pdf.text(say("noHistory"), { size: 12 });
  else entryTable(pdf, entries, say, language, true);
  return finish(pdf, say, "ownRecords", now, language);
}

export function entriesCsv(entries: Entry[], cut: boolean, language: Language): string {
  const say = words(language);
  return csv([
    [say("f_date"), say("col_type"), say("col_customer"), say("forWhat"), say("amount"), say("f_method"), say("col_status"), say("evidence"), say("receiptNo")],
    ...entries.map((entry) => [
      entry.on, say(`kind_${entry.kind}`), entry.customerNote ? `${entry.customerName}, ${entry.customerNote}` : entry.customerName, what(say, entry),
      entry.kind === "customer" ? null : plainRupees(entry.amountPaise), entry.method && say(`method_${entry.method}`), status(say, language, entry),
      (entry.evidence.length ? entry.evidence : (["self_reported"] as const)).map((level) => say(`proof_${level}`)).join(", "), entry.receipt,
    ]),
    ...(cut ? [[say("cut", { n: entries.length })]] : []),
  ]);
}

export function customerPdf(customer: CustomerDetail, entries: Entry[], cut: boolean, profile: Profile, language: Language, now = new Date()): Promise<Buffer> {
  const say = words(language);
  const pdf = new Pdf();
  pdf.header(say("statement"), [...owner(profile), `${say("col_customer")}: ${customer.note ? `${customer.name}, ${customer.note}` : customer.name}`]);
  if (profile.practice) pdf.stamp(say("practiceFile"));
  pdf.facts([
    { name: say("totalOrdered"), value: formatRupees(customer.orderedPaise), strong: true },
    { name: say("r_received"), value: formatRupees(customer.receivedPaise), strong: true },
    ...(customer.refundPaise > 0 ? [{ name: say("r_refunds"), value: formatRupees(customer.refundPaise) }] : []),
    { name: say("owes"), value: formatRupees(customer.duePaise), strong: true },
    ...(customer.advancePaise > 0 ? [{ name: STRINGS[language].unusedAdvances, value: formatRupees(customer.advancePaise), help: STRINGS[language].advancesApart }] : []),
  ]);
  if (customer.orders.length > 0) {
    pdf.heading(say("orders"));
    pdf.table(
      [{ title: say("f_date"), width: 80 }, { title: say("forWhat"), width: CONTENT_WIDTH - 80 - 320 }, { title: say("amount"), width: 80, align: "right" }, { title: say("r_received"), width: 80, align: "right" }, { title: say("owes"), width: 80, align: "right" }, { title: say("col_status"), width: 80 }],
      customer.orders.map((order) => [showDay(order.orderedOn, language), order.item, formatRupees(order.totalPaise), formatRupees(order.paidPaise), formatRupees(order.balancePaise), say(`status_${order.status}`)]),
    );
  }
  pdf.heading(say("payments"));
  if (cut) pdf.text(say("cut", { n: entries.length }), { weight: 700 });
  if (entries.length > 0) entryTable(pdf, entries, say, language, false);
  return finish(pdf, say, "ownRecords", now, language);
}
