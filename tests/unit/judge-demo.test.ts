import { beforeEach, describe, expect, it, vi } from "vitest";

const state = {
  userId: "user-1" as string | null,
  seedResult: { ok: true as const, seeded: 11, statementRows: 6 },
  seedError: null as unknown,
  resetError: null as unknown,
};

vi.mock("@/lib/supabase/server", () => ({
  currentUserId: vi.fn(async () => state.userId),
}));

vi.mock("@/lib/demo-seed", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/demo-seed")>();
  return {
    ...actual,
    resetAndSeedJudgeDemo: vi.fn(async () => {
      if (state.seedError) throw state.seedError;
      return state.seedResult;
    }),
  };
});

vi.mock("@/lib/ledger", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ledger")>();
  return {
    ...actual,
    resetDemo: vi.fn(async () => {
      if (state.resetError) throw state.resetError;
    }),
  };
});

import { POST as resetPost } from "@/app/api/demo/reset/route";
import { POST as seedPost } from "@/app/api/demo/seed/route";
import { JUDGE_DEMO_SUMMARY } from "@/lib/demo-seed";
import { DatabaseError } from "@/lib/ledger";
import { WORD_TABLE } from "@/lib/words";

beforeEach(() => {
  state.userId = "user-1";
  state.seedError = null;
  state.resetError = null;
});

describe("judge demo API isolation and reconciliation", () => {
  it("refuses unauthenticated seed calls with 401", async () => {
    state.userId = null;
    const res = await seedPost();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "signed_out" });
  });

  it("refuses non-demo real entrepreneur seed calls with 403 for DatabaseError(42501)", async () => {
    state.seedError = new DatabaseError("reset_and_seed_demo", "42501");
    const res = await seedPost();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "not_demo" });
  });

  it("refuses non-demo real entrepreneur seed calls with 403 for wrapped (42501) Error message", async () => {
    state.seedError = new Error("Database function reset_and_seed_demo failed (42501)");
    const res = await seedPost();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "not_demo" });
  });

  it("seeds the deterministic judge demo workspace for authorized demo users", async () => {
    const res = await seedPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, seeded: 11, statementRows: 6 });
  });

  it("returns 500 on unexpected non-auth seed failures", async () => {
    state.seedError = new DatabaseError("reset_and_seed_demo", "23505");
    const res = await seedPost();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "setup" });
  });

  it("refuses non-demo real entrepreneur reset calls with 403 for DatabaseError(42501)", async () => {
    state.resetError = new DatabaseError("reset_demo", "42501");
    const res = await resetPost();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "not_demo" });
  });

  it("refuses non-demo real entrepreneur reset calls with 403 for wrapped (42501) Error message", async () => {
    state.resetError = new Error("Database function reset_demo failed (42501)");
    const res = await resetPost();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "not_demo" });
  });

  it("reconciles every judge-demo summary total mathematically", () => {
    const { totals } = JUDGE_DEMO_SUMMARY;
    expect(totals.ordersPaise).toBe(90_000 + 80_000 + 50_000 + 9_000);
    expect(totals.allocatedPaise).toBe(90_000 + 30_000 + 9_000);
    expect(totals.advancesPaise).toBe(100_000);
    expect(totals.receivedPaise).toBe(totals.allocatedPaise + totals.advancesPaise);
    expect(totals.owedPaise).toBe(totals.ordersPaise - totals.allocatedPaise);
    expect(totals.expensesPaise).toBe(85_000 + 12_000 + 43_000);
    expect(JUDGE_DEMO_SUMMARY.statementRows).toBe(6);
  });

  it("provides unknown-sender clarification prompts in English, Hindi, and Kannada", () => {
    const [enIn, hiIn, knIn] = WORD_TABLE.whatInUnknown!;
    expect(enIn).toContain("incoming payment of {amount}");
    expect(enIn).toContain("Who sent this payment");
    expect(hiIn).toContain("{amount}");
    expect(knIn).toContain("{amount}");

    const [enOut, hiOut, knOut] = WORD_TABLE.whatOutUnknown!;
    expect(enOut).toContain("outgoing payment of {amount}");
    expect(hiOut).toContain("{amount}");
    expect(knOut).toContain("{amount}");
  });
});
