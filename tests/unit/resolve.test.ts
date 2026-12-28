import { describe, expect, it } from "vitest";
import type { Extraction } from "@/lib/gemini";
import type { BookCustomer } from "@/lib/ledger";
import { hear } from "@/lib/converse";

const book: BookCustomer[] = [
  { id: "l1", name: "Lakshmi", note: "Gandhi Nagar", aliases: ["Laxmi", "ಲಕ್ಷ್ಮಿ", "लक्ष्मी", "ಗಾಂಧಿ ನಗರ"], orders: [{ id: "o1", item: "Silk blouse", balancePaise: 120_000 }], advancePaise: 0 },
  { id: "l2", name: "Lakshmi", note: "Jayanagar", aliases: ["Laxmi", "ಲಕ್ಷ್ಮಿ", "लक्ष्मी", "ಜಯನಗರ"], orders: [{ id: "o2", item: "Churidar", balancePaise: 100_000 }], advancePaise: 0 },
  { id: "m", name: "Meena", note: null, aliases: ["ಮೀನಾ", "मीना"], orders: [{ id: "o3", item: "Blouse", balancePaise: 50_000 }], advancePaise: 0 },
  { id: "f", name: "Fatima", note: null, aliases: ["फ़ातिमा"], orders: [{ id: "o4", item: "Lehenga", balancePaise: 450_000 }, { id: "o5", item: "Silk blouse", balancePaise: 90_000 }, { id: "o6", item: "Cotton blouse", balancePaise: 60_000 }], advancePaise: 0 },
  { id: "k", name: "Kavya", note: null, aliases: [], orders: [], advancePaise: 0 },
];

function resolve(changes: Partial<Extraction>) {
  // A first message, with nothing open. Reduced to what phase 2 returned.
  const next = hear(
    null,
    { intent: "payment", several_payments: false, is_advance: false, other_one: "none", customer_name: "Meena", customer_name_latin: null, order_item: null, amount_rupees: "200", ...changes },
    book,
  );
  if ("aside" in next) return { question: next.aside };
  if ("question" in next) return { question: next.question };
  const { customerId, orderId, amountPaise } = next.draft;
  return { customerId, orderId, amountPaise };
}

describe("a first message", () => {
  it("finds the customer in any script, and her only unpaid order", () => {
    const meena = { customerId: "m", orderId: "o3", amountPaise: 20_000 };
    for (const name of ["Meena", " meena ", "ಮೀನಾ", "मीना"]) expect(resolve({ customer_name: name })).toEqual(meena);
    expect(resolve({ customer_name: "மீனா", customer_name_latin: "Meena" })).toEqual(meena);
    expect(resolve({ customer_name: "फातिमा", order_item: "lehenga" })).toMatchObject({ customerId: "f", orderId: "o4" });
  });

  it("asks which one when two customers share a name", () => {
    const question = { ask: "which_customer", name: "ಲಕ್ಷ್ಮಿ", choices: ["Lakshmi, Gandhi Nagar", "Lakshmi, Jayanagar"] };
    expect(resolve({ customer_name: "ಲಕ್ಷ್ಮಿ" })).toEqual({ question });
    expect(resolve({ customer_name: "ಜಯನಗರ ಲಕ್ಷ್ಮಿ" })).toMatchObject({ customerId: "l2" });
    expect(resolve({ customer_name: "Lakshmi Gandhi Nagar" })).toMatchObject({ customerId: "l1" });
  });

  it("asks when the name is missing or not hers, even if it looks close", () => {
    expect(resolve({ customer_name: null })).toEqual({ question: { ask: "customer" } });
    expect(resolve({ customer_name: " . " })).toEqual({ question: { ask: "customer" } });
    for (const name of ["Meenakshi", "Mee", "Meena Rao"]) expect(resolve({ customer_name: name })).toEqual({ question: { ask: "unknown_customer", name } });
  });

  it("asks which order when several fit, or none does", () => {
    const all = ["Lehenga", "Silk blouse", "Cotton blouse"];
    expect(resolve({ customer_name: "Fatima" })).toEqual({ question: { ask: "which_order", name: "Fatima", choices: all } });
    expect(resolve({ customer_name: "Fatima", order_item: "blouse" })).toEqual({ question: { ask: "which_order", name: "Fatima", choices: ["Silk blouse", "Cotton blouse"] } });
    expect(resolve({ customer_name: "Fatima", order_item: "saree" })).toEqual({ question: { ask: "which_order", name: "Fatima", choices: all } });
    expect(resolve({ order_item: "lehenga" })).toEqual({ question: { ask: "which_order", name: "Meena", choices: ["Blouse"] } });
    expect(resolve({ customer_name: "Fatima", order_item: "silk blouses" })).toMatchObject({ orderId: "o5" });
    expect(resolve({ customer_name: "Kavya" })).toEqual({ question: { ask: "nothing_owed", name: "Kavya" } });
  });

  it("asks for a missing amount and refuses more than the balance", () => {
    expect(resolve({ amount_rupees: null })).toEqual({ question: { ask: "amount", name: "Meena" } });
    expect(resolve({ amount_rupees: "0" })).toEqual({ question: { ask: "amount", name: "Meena" } });
    expect(resolve({ amount_rupees: "500" })).toMatchObject({ amountPaise: 50_000 });
    expect(resolve({ amount_rupees: "500.01" })).toEqual({ question: { ask: "too_much", name: "Meena", balancePaise: 50_000 } });
  });

  it("declines anything that is not one payment", () => {
    expect(resolve({ intent: "other" })).toEqual({ question: { ask: "unsupported" } });
    expect(resolve({ several_payments: true })).toEqual({ question: { ask: "one_payment" } });
  });
});
