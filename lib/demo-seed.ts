import "server-only";
import { z } from "zod";
import { call } from "./ledger";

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

const seedResultSchema = z.object({
  ok: z.literal(true),
  seeded: z.number().int().positive(),
  statementRows: z.number().int().nonnegative(),
});

export type SeedResult = z.infer<typeof seedResultSchema>;

/**
 * Resets and deterministically populates the single isolated SakhiBiz Judge Demo workspace
 * via a single atomic PostgreSQL transaction (`public.reset_and_seed_demo`).
 *
 * Security & atomicity:
 * - PostgreSQL enforces `private.demo_users` membership before any delete or insert (raises 42501).
 * - If any step inside the RPC fails, PostgreSQL rolls back the entire transaction including the reset,
 *   so no partially seeded state is ever committed or visible.
 */
export async function resetAndSeedJudgeDemo(): Promise<SeedResult> {
  return call(seedResultSchema, "reset_and_seed_demo");
}
