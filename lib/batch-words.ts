import type { BatchChoice, BatchItem, BatchQuestion, SavedLine } from "./batch-types";
import { showQuantity } from "./catalogue";
import { showDay } from "./dates";
import type { Language } from "./languages";
import { formatRupees } from "./money";
import type { Say } from "./words";

export function askText(say: Say, question: BatchQuestion): string {
  const name = "name" in question ? question.name : "";
  switch (question.ask) {
    case "too_much": return say("q_too_much", { name, amount: formatRupees(question.balancePaise) });
    case "advance_too_much": return say("q_advance_too_much", { name, amount: formatRupees(question.availablePaise) });
    default: return say(`q_${question.ask}`, { name });
  }
}

export function choiceText(say: Say, choice: BatchChoice, question: BatchQuestion | null): string {
  if ("customer" in choice) return choice.customer;
  if ("newCustomer" in choice) return say("c_new", { name: choice.newCustomer });
  if ("order" in choice) return say("c_order", { item: choice.order.item, amount: formatRupees(choice.order.balancePaise) });
  if ("noOrder" in choice) return say("c_noOrder");
  if ("split" in choice) return say("c_split", { item: choice.split.item, amount: formatRupees(choice.split.orderPaise), rest: formatRupees(choice.split.advancePaise) });
  if ("useAll" in choice) return say("c_useAll", { amount: formatRupees(choice.useAll) });
  if ("another" in choice) return say("c_another");
  if ("business" in choice) return say("c_business");
  if ("paidSale" in choice) return say("c_paidSale", { item: choice.paidSale.item, amount: formatRupees(choice.paidSale.amountPaise) });
  if ("listed" in choice) return say("c_listed", { item: choice.listed.name, amount: formatRupees(choice.listed.paise) });
  if ("refundOrder" in choice) return say("c_refundOrder", { item: choice.refundOrder.item, amount: formatRupees(choice.refundOrder.leftPaise) });
  return say(question?.ask === "business" ? "c_personal" : "leaveOut");
}

/** The short facts under the amount: what for, how, which day, and what is still owed after it. */
export function itemFacts(say: Say, item: BatchItem, language: Language, today: string): string[] {
  const { event } = item;
  return [
    event.type === "expense" && event.category ? [say(`cat_${event.category}`), event.item].filter(Boolean).join(": ") : null,
    event.type === "income" ? event.item : null,
    item.order && event.type !== "order" ? say("onOrder", { item: item.order }) : event.type !== "expense" && event.type !== "income" ? event.item : null,
    event.type === "order" && event.quantityMilli ? say("quantityFact", { n: showQuantity(event.quantityMilli), unit: item.listed ? say(`unit_${item.listed.unit}`) : "" }).trim() : null,
    item.listed?.paise && item.listed.paise !== event.amountPaise ? say("listPriceFact", { item: item.listed.name, amount: formatRupees(item.listed.paise) }) : null,
    event.method ? say(`method_${event.method}`) : null,
    event.on && event.on !== today ? showDay(event.on, language) : null,
    event.dueOn ? say("dueWord", { day: showDay(event.dueOn, language) }) : null,
    item.creditPaise > 0 ? say("asCredit", { amount: formatRupees(item.creditPaise) }) : null,
    item.balanceAfterPaise !== null && event.type !== "order_cancel" ? (item.balanceAfterPaise > 0 ? say("stillDue", { amount: formatRupees(item.balanceAfterPaise) }) : say("paidUp")) : null,
  ].filter((fact): fact is string => fact !== null && fact !== "");
}

/** What the phone reads aloud. */
export function reviewSpeech(say: Say, items: BatchItem[], language: Language, today: string): string {
  const lines = items.map((item) => {
    const facts = [say(`kind_${item.event.type}`), item.who?.label ?? item.event.name, item.event.amountPaise === null ? null : formatRupees(item.event.amountPaise)];
    return [...facts, ...(item.question ? [askText(say, item.question)] : itemFacts(say, item, language, today))].filter(Boolean).join(", ");
  });
  return [say("reviewTitle"), ...lines].join(". ");
}

export const savedText = (say: Say, line: SavedLine): string =>
  [say(`kind_${line.kind}`), line.customerName, line.kind === "customer" ? null : line.item].filter(Boolean).join(", ");
