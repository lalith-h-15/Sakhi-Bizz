import { describe, expect, it } from "vitest";
import { hear } from "@/lib/converse";
import type { Extraction } from "@/lib/events";
import type { BookCustomer } from "@/lib/ledger";

// The ten sentences of phase 6.2. The extraction beside each is what a right answer from Gemini looks like.
// These tests show what the app then does with it. Whether Gemini gives that answer is `npm run test:live:phase6`.

const order = (id: string, item: string, balancePaise: number) => ({ id, item, balancePaise });
const lakshmi: BookCustomer = { id: "l", name: "Lakshmi", note: null, aliases: [], orders: [order("o-l", "Blouse", 100_000)], advancePaise: 0 };
const meena: BookCustomer = { id: "n", name: "Meena", note: null, aliases: [], orders: [order("o-n", "Blouse", 50_000)], advancePaise: 0 };
const meera: BookCustomer = { ...meena, id: "r", name: "Meera", orders: [order("o-r", "Kurti", 60_000)] };
const nothing: Extraction = { intent: "payment", several_payments: false, is_advance: false, other_one: "none", customer_name: null, customer_name_latin: null, order_item: null, amount_rupees: null };
const from = (name: string, more: Partial<Extraction> = {}): Extraction => ({ ...nothing, customer_name: name, customer_name_latin: name, ...more });
const asks = (ask: string) => ({ question: expect.objectContaining({ ask }) });
const card = (customerId: string, amountPaise: number) => ({ draft: expect.objectContaining({ customerId, amountPaise }), propose: expect.anything() });

describe("what the app does with the ten sentences", () => {
  it.each([
    ["Lakshmi paid me 500 rupees today for her blouse stitching.", from("Lakshmi", { order_item: "blouse", amount_rupees: "500" }), card("l", 50_000)],
    ["Meera paid 300 rupees.", from("Meera", { amount_rupees: "300" }), card("r", 30_000)],
    ["Lakshmi gave me 200 rupees yesterday.", from("Lakshmi", { amount_rupees: "200" }), card("l", 20_000)],
    ["She paid the remaining amount.", nothing, asks("customer")],
    ["A customer paid me 500 rupees.", { ...nothing, amount_rupees: "500" }, asks("customer")],
    ["Lakshmi paid 500 and Meera paid 300.", from("Lakshmi", { several_payments: true, amount_rupees: "500" }), { aside: { ask: "one_payment" } }],
    ["I received 500 rupees, but I don't know who sent it.", { ...nothing, amount_rupees: "500" }, asks("customer")],
    ["I received money for two different orders.", { ...nothing, several_payments: true }, { aside: { ask: "one_payment" } }],
    ["Cancel the payment I just entered.", { ...nothing, intent: "other" as const }, { aside: { ask: "unsupported" } }],
    ["Lakshmi paid me some money, maybe four or five hundred.", from("Lakshmi"), asks("amount")],
  ])("%s", (_sentence, extraction, expected) => {
    expect(hear(null, extraction, [lakshmi, meena, meera])).toMatchObject(expected);
  });

  it("never takes Meera for Meena when only Meena is known", () => {
    expect(hear(null, from("Meera", { amount_rupees: "300" }), [lakshmi, meena])).toMatchObject(asks("unknown_customer"));
  });
});
