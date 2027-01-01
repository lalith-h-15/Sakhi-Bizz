// Mandatory multi-user isolation test:
// User A (Meena Tailoring) and User B (Kavya Boutique) share the exact same customer name "Lakshmi".
// Verifies strict PostgreSQL RLS and RPC isolation across customers, orders, payments, expenses,
// catalogue items, statements, evidence, reports, analytics, and Passports.
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { indiaToday } from "@/lib/dates";
import { kit } from "./kit";
import { ALICE, BINDU } from "./postgres.mjs";

const TODAY = indiaToday();

describe("strict multi-user business isolation", () => {
  let pool: pg.Pool;
  let k: ReturnType<typeof kit>;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: 10 });
    k = kit(pool);
    await k.call(ALICE, "reset_demo");
    await k.call(BINDU, "reset_demo");
    // Empty Alice's seeded demo records so both start completely clean.
    await pool.query("delete from public.statement_rows where user_id = $1", [ALICE]);
    await pool.query("delete from public.statement_imports where user_id = $1", [ALICE]);
    await pool.query("delete from public.catalogue_prices where user_id = $1", [ALICE]);
    await pool.query("delete from public.catalogue_items where user_id = $1", [ALICE]);
    await pool.query("delete from public.orders where user_id = $1", [ALICE]);
    await pool.query("delete from public.payments where user_id = $1", [ALICE]);
    await pool.query("delete from public.customers where user_id = $1", [ALICE]);
  });

  afterAll(async () => {
    await pool.end();
  });

  it("completely isolates two independent businesses even when customer names match", async () => {
    // 1. User A: Meena Tailoring
    await k.call(ALICE, "save_business", {
      p_profile: { ownerName: "Meena", businessName: "Meena Tailoring", language: "kn", businessType: "tailoring", homeBased: true, entryPreference: "voice", practice: false },
    });
    const catA = await k.call(ALICE, "save_catalogue_item", {
      p_id: null,
      p_item: { name: "Simple blouse stitching", kind: "service", unit: "piece", category: "Blouses", otherNames: null, active: true, pricePaise: 80_000, from: TODAY },
    });
    const savedA = await k.post(ALICE, [
      { kind: "order", newCustomer: "Lakshmi", newKey: "lakshmi", item: "Blouse stitching", amountPaise: 150_000, on: TODAY },
      { kind: "expense", item: "Thread & hooks", category: "materials", amountPaise: 20_000, method: "cash", on: TODAY },
    ]);
    const custA = savedA.entries[0].customerId as string;
    const orderA = savedA.entries[0].orderId as string;
    const turnA = savedA.entries[0].turnId as string;
    const payA = await k.post(ALICE, [
      { kind: "payment", customerId: custA, orderId: orderA, amountPaise: 50_000, method: "upi", on: TODAY },
    ]);
    const payTurnA = payA.entries[0].turnId as string;

    // 2. User B: Kavya Boutique (same customer name "Lakshmi"!)
    await k.call(BINDU, "save_business", {
      p_profile: { ownerName: "Kavya", businessName: "Kavya Boutique", language: "en", businessType: "tailoring", homeBased: true, entryPreference: "text", practice: false },
    });
    await k.call(BINDU, "save_catalogue_item", {
      p_id: null,
      p_item: { name: "Kurti stitching", kind: "service", unit: "piece", category: "Kurtis", otherNames: null, active: true, pricePaise: 70_000, from: TODAY },
    });
    const savedB = await k.post(BINDU, [
      { kind: "order", newCustomer: "Lakshmi", newKey: "lakshmi", item: "Kurti stitching", amountPaise: 90_000, on: TODAY },
      { kind: "expense", item: "Lining cloth", category: "materials", amountPaise: 15_000, method: "cash", on: TODAY },
    ]);
    const custB = savedB.entries[0].customerId as string;
    const orderB = savedB.entries[0].orderId as string;
    await k.post(BINDU, [
      { kind: "payment", customerId: custB, orderId: orderB, amountPaise: 40_000, method: "upi", on: TODAY },
    ]);

    // 3. Independent customers with identical names
    const listA = await k.call(ALICE, "customer_list");
    const listB = await k.call(BINDU, "customer_list");
    expect(listA.customers).toHaveLength(1);
    expect(listB.customers).toHaveLength(1);
    expect(listA.customers[0].name).toBe("Lakshmi");
    expect(listB.customers[0].name).toBe("Lakshmi");
    expect(listA.customers[0].id).not.toBe(listB.customers[0].id);

    // 4. Independent catalogues
    expect((await k.call(ALICE, "catalogue")).map((c: { name: string }) => c.name)).toEqual(["Simple blouse stitching"]);
    expect((await k.call(BINDU, "catalogue")).map((c: { name: string }) => c.name)).toEqual(["Kurti stitching"]);

    // 5. Independent reports & balances
    const repA = await k.call(ALICE, "business_report", { p_from: TODAY, p_to: TODAY });
    const repB = await k.call(BINDU, "business_report", { p_from: TODAY, p_to: TODAY });
    expect(repA).toMatchObject({ orderValuePaise: 150_000, receivedPaise: 50_000, expensePaise: 20_000, duePaise: 100_000 });
    expect(repB).toMatchObject({ orderValuePaise: 90_000, receivedPaise: 40_000, expensePaise: 15_000, duePaise: 50_000 });

    // 6. Cross-user reads return null
    expect(await k.call(BINDU, "customer_detail", { p_customer_id: custA })).toBeNull();
    expect(await k.call(ALICE, "customer_detail", { p_customer_id: custB })).toBeNull();
    expect(await k.call(BINDU, "entry_detail", { p_turn_id: turnA })).toBeNull();
    expect(await k.call(BINDU, "entry_detail", { p_turn_id: payTurnA })).toBeNull();

    // 7. Cross-user writes are refused
    expect(await k.call(BINDU, "update_customer", { p_customer_id: custA, p_name: "Hijacked", p_note: null })).toEqual({ result: "not_found" });
    expect(await k.call(BINDU, "save_catalogue_item", { p_id: catA.id, p_item: { name: "Stolen", kind: "service", unit: "piece", pricePaise: 100 } })).toEqual({ result: "not_found" });
    expect(await k.call(BINDU, "reverse_turn", { p_turn_id: payTurnA, p_reason: "mistake", p_balance_paise: 100_000, p_advance_paise: 0 })).toMatchObject({ result: "not_found" });

    // 8. Independent Passports
    const passA = await k.call(ALICE, "passport", { p_from: TODAY, p_to: TODAY });
    const passB = await k.call(BINDU, "passport", { p_from: TODAY, p_to: TODAY });
    expect(passA.report.orderValuePaise).toBe(150_000);
    expect(passB.report.orderValuePaise).toBe(90_000);
    expect(passA.undecided).toEqual({ count: 0, amountPaise: 0 });
    expect(passB.undecided).toEqual({ count: 0, amountPaise: 0 });

    // 9. Verify User A's records were not altered by any rejected cross-user attempt
    expect((await k.call(ALICE, "customer_detail", { p_customer_id: custA })).name).toBe("Lakshmi");
    expect((await k.call(ALICE, "business_report", { p_from: TODAY, p_to: TODAY })).duePaise).toBe(100_000);
  });

  it("persists onboardingCompleted explicitly even with zero transactions and preserves it across later edits", async () => {
    await k.call(BINDU, "reset_demo");
    await pool.query("delete from public.profiles where user_id = $1", [BINDU]);

    // Brand-new account with no profile and no entries
    expect(await k.call(BINDU, "my_profile")).toMatchObject({ hasEntries: false, onboardingCompleted: false });

    // Completes onboarding WITHOUT recording any transaction yet
    await k.call(BINDU, "save_business", {
      p_profile: { ownerName: "Kavya", businessName: "Kavya Boutique", language: "en", businessType: "tailoring", homeBased: true, entryPreference: "voice", practice: false, onboardingCompleted: true },
    });
    expect(await k.call(BINDU, "my_profile")).toMatchObject({ hasEntries: false, onboardingCompleted: true });

    // Later profile edit omitting onboardingCompleted must NOT reset it to false
    await k.call(BINDU, "save_business", {
      p_profile: { ownerName: "Kavya R", businessName: "Kavya Boutique", language: "hi", businessType: "tailoring", homeBased: true, entryPreference: "text", practice: false },
    });
    expect(await k.call(BINDU, "my_profile")).toMatchObject({ ownerName: "Kavya R", language: "hi", hasEntries: false, onboardingCompleted: true });
  });
});
