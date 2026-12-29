import "server-only";
import { createHash } from "node:crypto";
import type { Post, StoredItem } from "./batch";
import { addDocument, confirmBatch, saveBatch } from "./book";
import { addDays, indiaToday } from "./dates";
import { resetDemo } from "./ledger";
import { saveBusiness, saveItem, decideRow, importStatement, statementBook } from "./records";
import type { StatementRow } from "./statement";

/**
 * Deterministic 1x1-valid minimal PNG representing a synthetic demo receipt.
 * Contains no real personal or financial data. Always labeled as practice/demo.
 */
const DEMO_RECEIPT_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/** Fixed UUIDs so repeated resets produce an identical, reproducible judge-demo dataset. */
const IDS = {
  lakshmiOrder: "11111111-1111-4111-8111-000000000001",
  lakshmiPay: "11111111-1111-4111-8111-000000000002",
  meenaOrder: "11111111-1111-4111-8111-000000000003",
  meenaPay: "11111111-1111-4111-8111-000000000004",
  fatimaOrder: "11111111-1111-4111-8111-000000000005",
  anitaOrder: "11111111-1111-4111-8111-000000000006",
  anitaPay: "11111111-1111-4111-8111-000000000007",
  sujataAdvance: "11111111-1111-4111-8111-000000000008",
  expenseMaterials: "11111111-1111-4111-8111-000000000009",
  expenseTransport: "11111111-1111-4111-8111-000000000010",
  expenseRent: "11111111-1111-4111-8111-000000000011",
} as const;

export const JUDGE_DEMO_SUMMARY = {
  businessName: "Asha Tailoring House (SakhiBiz Judge Demo)",
  ownerName: "Asha Devi (Demo)",
  totals: {
    ordersPaise: 229_000, // ₹2,290 (900 + 800 + 500 + 90)
    receivedPaise: 229_000, // ₹2,290 (900 + 300 + 1,000 advance + 90)
    allocatedPaise: 129_000, // ₹1,290 (900 + 300 + 90)
    advancesPaise: 100_000, // ₹1,000 (Sujata)
    owedPaise: 100_000, // ₹1,000 (Meena 500 + Fatima 500)
    expensesPaise: 140_000, // ₹1,400 (850 + 120 + 430)
  },
  statementRows: 6,
} as const;

function makePost(overrides: Partial<Post> & Pick<Post, "kind" | "on">): Post {
  return {
    amountPaise: null,
    item: null,
    customerId: null,
    newCustomer: null,
    newKey: null,
    aliases: [],
    remember: null,
    orderId: null,
    forItem: null,
    restAsAdvance: false,
    dueOn: null,
    method: null,
    category: null,
    catalogueItemId: null,
    quantityMilli: null,
    ...overrides,
  };
}

function makeItem(id: string, said: string, post: Post, forItem: string | null = null): StoredItem {
  return {
    id,
    said: `[DEMO] ${said}`,
    inputKind: "typed",
    event: {
      type: post.kind,
      name: post.newCustomer,
      latin: null,
      item: post.item,
      amountPaise: post.amountPaise,
      isAdvance: post.kind === "payment" && !post.forItem && !post.orderId,
      on: post.on,
      dueOn: post.dueOn,
      category: post.category,
      method: post.method,
      purpose: "business",
      quantityMilli: post.quantityMilli,
    },
    picks: {},
    forItem,
    post,
  };
}

function fingerprint(source: "upi", on: string, direction: "in" | "out", amountPaise: number, reference: string): string {
  return createHash("sha256").update(`${source}|${on}|${direction}|${amountPaise}|${reference}`).digest("hex").slice(0, 32);
}

/**
 * Resets and deterministically populates the single isolated SakhiBiz Judge Demo workspace.
 * Security: Calls `resetDemo()` first, which enforces `private.demo_users` membership inside PostgreSQL
 * (raises 42501 `not a demo user` for any real entrepreneur account before modifying any data).
 */
export async function resetAndSeedJudgeDemo(): Promise<{ ok: true; seeded: number; statementRows: number }> {
  // 1. Database-enforced guard + full clean reset (fails with 42501 if not in private.demo_users).
  await resetDemo();

  const today = indiaToday();
  const d = (offset: number) => addDays(today, offset);

  // 2. Business profile — explicitly marked `practice: true`.
  await saveBusiness({
    ownerName: JUDGE_DEMO_SUMMARY.ownerName,
    businessName: JUDGE_DEMO_SUMMARY.businessName,
    language: "en",
    businessType: "tailoring",
    homeBased: true,
    entryPreference: "voice",
    practice: true,
  });

  // 3. Catalogue items (services & products with prices).
  const catBlouse = await saveItem(null, {
    name: "Blouse stitching", otherNames: "blouse, choli", kind: "service", unit: "piece",
    category: "Tailoring", active: true, pricePaise: 45_000, from: d(-60),
  });
  const catFall = await saveItem(null, {
    name: "Saree fall & pico", otherNames: "fall, pico", kind: "service", unit: "piece",
    category: "Tailoring", active: true, pricePaise: 15_000, from: d(-60),
  });
  await saveItem(null, {
    name: "Kurta set", otherNames: "kurta, salwar", kind: "product", unit: "piece",
    category: "Tailoring", active: true, pricePaise: 95_000, from: d(-60),
  });
  const catZip = await saveItem(null, {
    name: "Zip repair", otherNames: "zipper, chain", kind: "service", unit: "piece",
    category: "Repairs", active: true, pricePaise: 9_000, from: d(-60),
  });

  // 4. Coherent synthetic orders, payments, advances & expenses via the real batch RPC.
  const items: StoredItem[] = [
    // Paid order — Lakshmi (₹900, 2x ₹450)
    makeItem(IDS.lakshmiOrder, "Lakshmi ordered 2 blouse stitching for 900", makePost({
      kind: "order", on: d(-12), amountPaise: 90_000, item: "Blouse stitching",
      newCustomer: "Lakshmi", newKey: "lakshmi", aliases: ["Lakshmi akka"],
      remember: "Near temple (demo)", catalogueItemId: catBlouse.id ?? null, quantityMilli: 2_000,
    })),
    makeItem(IDS.lakshmiPay, "Lakshmi paid 900 by UPI for blouse stitching", makePost({
      kind: "payment", on: d(-12), amountPaise: 90_000, item: "Blouse stitching",
      newCustomer: "Lakshmi", newKey: "lakshmi", forItem: IDS.lakshmiOrder, method: "upi",
    }), IDS.lakshmiOrder),

    // Partially paid & overdue order — Meena (₹800 total, ₹300 paid, ₹500 owed)
    makeItem(IDS.meenaOrder, "Meena ordered blouse stitching for 800", makePost({
      kind: "order", on: d(-8), dueOn: d(-1), amountPaise: 80_000, item: "Blouse stitching",
      newCustomer: "Meena", newKey: "meena", aliases: ["Meena di"],
      remember: "Tailoring regular (demo)", catalogueItemId: catBlouse.id ?? null, quantityMilli: 1_000,
    })),
    makeItem(IDS.meenaPay, "Meena paid 300 by UPI for blouse stitching", makePost({
      kind: "payment", on: d(-8), amountPaise: 30_000, item: "Blouse stitching",
      newCustomer: "Meena", newKey: "meena", forItem: IDS.meenaOrder, method: "upi",
    }), IDS.meenaOrder),

    // Unpaid & due-soon order — Fatima (₹500 total, ₹0 paid, ₹500 owed)
    makeItem(IDS.fatimaOrder, "Fatima ordered saree fall & pico for 500", makePost({
      kind: "order", on: d(-5), dueOn: d(3), amountPaise: 50_000, item: "Saree fall & pico",
      newCustomer: "Fatima", newKey: "fatima", aliases: ["Fatima bi"],
      remember: "Market road (demo)", catalogueItemId: catFall.id ?? null, quantityMilli: 1_000,
    })),

    // Paid order — Anita (₹90 cash)
    makeItem(IDS.anitaOrder, "Anita ordered zip repair for 90", makePost({
      kind: "order", on: d(-1), amountPaise: 9_000, item: "Zip repair",
      newCustomer: "Anita", newKey: "anita", aliases: [],
      remember: "School lane (demo)", catalogueItemId: catZip.id ?? null, quantityMilli: 1_000,
    })),
    makeItem(IDS.anitaPay, "Anita paid 90 cash for zip repair", makePost({
      kind: "payment", on: d(-1), amountPaise: 9_000, item: "Zip repair",
      newCustomer: "Anita", newKey: "anita", forItem: IDS.anitaOrder, method: "cash",
    }), IDS.anitaOrder),

    // Advance without order — Sujata (₹1,000 UPI)
    makeItem(IDS.sujataAdvance, "Sujata gave 1000 advance by UPI", makePost({
      kind: "payment", on: d(-3), amountPaise: 100_000,
      newCustomer: "Sujata", newKey: "sujata", aliases: [],
      remember: "Demo advance customer", method: "upi",
    })),

    // Business expenses (₹1,400 total)
    makeItem(IDS.expenseMaterials, "Spent 850 on lining cloth at Priya Textiles by UPI", makePost({
      kind: "expense", on: d(-6), amountPaise: 85_000, item: "PRIYA TEXTILES lining cloth",
      category: "materials", method: "upi",
    })),
    makeItem(IDS.expenseTransport, "Spent 120 on auto to market in cash", makePost({
      kind: "expense", on: d(-2), amountPaise: 12_000, item: "Auto to market",
      category: "transport", method: "cash",
    })),
    makeItem(IDS.expenseRent, "Spent 430 on shop electricity by UPI", makePost({
      kind: "expense", on: d(-2), amountPaise: 43_000, item: "Shop electricity",
      category: "rent", method: "upi",
    })),
  ];

  const saved = await saveBatch(null, "en", items);
  if (saved.result !== "saved") throw new Error("demo_seed_batch_save_failed");

  const confirmed = await confirmBatch(saved.id, saved.version, items.map((item) => item.id));
  if (confirmed.result !== "saved") throw new Error(`demo_seed_batch_confirm_failed:${confirmed.result}`);

  const turnByItem = new Map(confirmed.entries.map((entry) => [entry.itemId, entry.turnId]));
  const lakshmiPayTurn = turnByItem.get(IDS.lakshmiPay);
  const materialsTurn = turnByItem.get(IDS.expenseMaterials);

  // 5. Attach a synthetic receipt image to the materials expense (demonstrates document_supported).
  if (materialsTurn) {
    await addDocument(materialsTurn, "image/png", DEMO_RECEIPT_PNG_BASE64);
  }

  // 6. Import synthetic UPI statement showing matched/reconciled, unknown (₹2,000), open & personal rows.
  const rows: Omit<StatementRow, "twin">[] = [
    {
      line: 2, on: d(-12), direction: "in", amountPaise: 90_000, reference: "DEMO00000101",
      counterparty: "LAKSHMI", description: "SYNTHETIC DEMO UPI blouse stitching",
      fingerprint: fingerprint("upi", d(-12), "in", 90_000, "DEMO00000101"),
    },
    {
      line: 3, on: d(-6), direction: "out", amountPaise: 85_000, reference: "DEMO00000102",
      counterparty: "PRIYA TEXTILES", description: "SYNTHETIC DEMO UPI lining cloth",
      fingerprint: fingerprint("upi", d(-6), "out", 85_000, "DEMO00000102"),
    },
    {
      line: 4, on: d(-5), direction: "in", amountPaise: 200_000, reference: "DEMO00000103",
      counterparty: null, description: "SYNTHETIC DEMO UPI incoming payment — unknown sender",
      fingerprint: fingerprint("upi", d(-5), "in", 200_000, "DEMO00000103"),
    },
    {
      line: 5, on: d(-4), direction: "out", amountPaise: 100_000, reference: "DEMO00000104",
      counterparty: "ANU SISTER", description: "SYNTHETIC DEMO family transfer",
      fingerprint: fingerprint("upi", d(-4), "out", 100_000, "DEMO00000104"),
    },
    {
      line: 6, on: d(-3), direction: "out", amountPaise: 64_000, reference: "DEMO00000105",
      counterparty: "RAVI KIRANA STORE", description: "SYNTHETIC DEMO groceries or shop supplies",
      fingerprint: fingerprint("upi", d(-3), "out", 64_000, "DEMO00000105"),
    },
    {
      line: 7, on: d(-1), direction: "in", amountPaise: 9_000, reference: "DEMO00000106",
      counterparty: "SHAKER", description: "SYNTHETIC DEMO UPI payment",
      fingerprint: fingerprint("upi", d(-1), "in", 9_000, "DEMO00000106"),
    },
  ];

  const fileHash = createHash("sha256").update(`SYNTHETIC-judge-demo-upi.csv:${today}`).digest("hex").slice(0, 32);
  const imported = await importStatement(
    { source: "upi", name: "SYNTHETIC-judge-demo-upi.csv", hash: fileHash, mapping: { date: 0, reference: 1, counterparty: 2, type: 3, amount: 4, description: 5 } },
    rows,
    [],
    true,
  );
  if (imported.result !== "imported") throw new Error("demo_seed_statement_failed");

  // 7. Reconcile the two matched rows and mark the personal/unknown states.
  const allRows = (await statementBook("all", 0)).rows;
  const byRef = new Map(allRows.filter((row) => row.reference).map((row) => [row.reference!, row.id]));

  const r1 = byRef.get("DEMO00000101");
  if (r1 && lakshmiPayTurn) await decideRow(r1, { do: "link", turnId: lakshmiPayTurn });

  const r2 = byRef.get("DEMO00000102");
  if (r2 && materialsTurn) await decideRow(r2, { do: "link", turnId: materialsTurn });

  const r3 = byRef.get("DEMO00000103");
  if (r3) await decideRow(r3, { do: "set", state: "unknown" });

  const r4 = byRef.get("DEMO00000104");
  if (r4) await decideRow(r4, { do: "set", state: "personal" });

  return { ok: true, seeded: items.length, statementRows: rows.length };
}
