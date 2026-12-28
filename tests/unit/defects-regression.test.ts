import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveTrustedClientIp } from "@/lib/client-ip";
import { resetRateLimitsForTest } from "@/lib/rate-limit";
import type { Card } from "@/lib/turn-types";

const { currentUserId, openConversation, confirmTurn, signInWithPassword, mockHeaders, redirect } = vi.hoisted(() => ({
  currentUserId: vi.fn<() => Promise<string | null>>(),
  openConversation: vi.fn(),
  confirmTurn: vi.fn(),
  signInWithPassword: vi.fn(),
  mockHeaders: vi.fn<() => Promise<Headers>>(),
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  currentUserId,
  supabaseServer: async () => ({ auth: { signInWithPassword } }),
}));
vi.mock("@/lib/ledger", () => ({
  openConversation,
  confirmTurn,
  cancelTurn: vi.fn(),
  correctTurn: vi.fn(),
}));
vi.mock("@/lib/env", () => ({ env: () => "demo@example.com" }));
vi.mock("next/headers", () => ({ headers: mockHeaders }));
vi.mock("next/navigation", () => ({ redirect }));

import { signIn } from "@/app/sign-in/actions";
import { decide } from "@/lib/decide";

const TURN_ID = "11111111-1111-4111-8111-111111111111";

const makeCard = (overrides: Partial<Card> = {}): Card => ({
  turnId: TURN_ID,
  kind: "payment",
  customerName: "Meena",
  customerNote: null,
  item: "Blouse",
  amountPaise: 30_000,
  orderPaise: 30_000,
  balanceBeforePaise: 100_000,
  balanceAfterPaise: 70_000,
  advanceBeforePaise: 0,
  advanceAfterPaise: 0,
  ...overrides,
});

function confirmRequest(body?: object) {
  return new Request(`http://localhost:3100/api/turns/${TURN_ID}/confirm`, {
    method: "POST",
    ...(body && { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
}

describe("Defect 1 — stale confirmation proposals", () => {
  beforeEach(() => {
    currentUserId.mockReset();
    openConversation.mockReset();
    confirmTurn.mockReset();
    currentUserId.mockResolvedValue("user-1");
  });

  it("rejects ₹1,000 → ₹800 stale proposal (₹300 proposed, ₹200 paid elsewhere) and refreshes figures", async () => {
    const liveCard = makeCard({ balanceBeforePaise: 80_000, balanceAfterPaise: 50_000 });
    openConversation.mockResolvedValue({ card: liveCard });

    const response = await decide(
      "confirm",
      Promise.resolve({ id: TURN_ID }),
      confirmRequest({ expected: { balanceBeforePaise: 100_000, advanceBeforePaise: 0 } }),
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ result: "stale", card: liveCard });
    expect(confirmTurn).not.toHaveBeenCalled();

    // Explicit reconfirmation with the refreshed snapshot proceeds to confirm_turn().
    confirmTurn.mockResolvedValue({ result: "confirmed", payment: { paymentId: "22222222-2222-4222-8222-222222222222" } });
    const retry = await decide(
      "confirm",
      Promise.resolve({ id: TURN_ID }),
      confirmRequest({ expected: { balanceBeforePaise: 80_000, advanceBeforePaise: 0 } }),
    );
    expect(retry.status).toBe(200);
    expect(confirmTurn).toHaveBeenCalledWith(TURN_ID);
  });

  it("rejects stale advance proposal when partial advance consumption leaves a non-negative balance", async () => {
    const liveCard = makeCard({
      kind: "use_advance",
      amountPaise: 20_000,
      orderPaise: 20_000,
      balanceBeforePaise: 80_000,
      balanceAfterPaise: 60_000,
      advanceBeforePaise: 40_000,
      advanceAfterPaise: 20_000,
    });
    openConversation.mockResolvedValue({ card: liveCard });

    const response = await decide(
      "confirm",
      Promise.resolve({ id: TURN_ID }),
      confirmRequest({ expected: { balanceBeforePaise: 80_000, advanceBeforePaise: 50_000 } }),
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ result: "stale", card: liveCard });
    expect(confirmTurn).not.toHaveBeenCalled();
  });

  it("confirms normally when financial state is unchanged", async () => {
    openConversation.mockResolvedValue({ card: makeCard() });
    confirmTurn.mockResolvedValue({ result: "confirmed", payment: { paymentId: "22222222-2222-4222-8222-222222222222" } });

    const response = await decide(
      "confirm",
      Promise.resolve({ id: TURN_ID }),
      confirmRequest({ expected: { balanceBeforePaise: 100_000, advanceBeforePaise: 0 } }),
    );
    expect(response.status).toBe(200);
    expect(confirmTurn).toHaveBeenCalledWith(TURN_ID);
  });

  it("fails closed with 400 bad_input when expected snapshot is missing, null, incomplete, or malformed", async () => {
    for (const req of [
      undefined,
      confirmRequest(),
      confirmRequest({}),
      confirmRequest({ expected: null }),
      confirmRequest({ expected: { balanceBeforePaise: 100_000 } }),
      confirmRequest({ expected: { balanceBeforePaise: -1, advanceBeforePaise: 0 } }),
      confirmRequest({ expected: { balanceBeforePaise: "1000", advanceBeforePaise: 0 } }),
    ]) {
      const response = await decide("confirm", Promise.resolve({ id: TURN_ID }), req);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "bad_input" });
    }
    expect(openConversation).not.toHaveBeenCalled();
    expect(confirmTurn).not.toHaveBeenCalled();
  });

  it("ignores forged financial values alongside a valid expected snapshot", async () => {
    openConversation.mockResolvedValue({ card: makeCard() });
    confirmTurn.mockResolvedValue({ result: "confirmed", payment: { paymentId: "22222222-2222-4222-8222-222222222222" } });

    const response = await decide(
      "confirm",
      Promise.resolve({ id: TURN_ID }),
      confirmRequest({
        expected: { balanceBeforePaise: 100_000, advanceBeforePaise: 0 },
        amountPaise: 1,
        orderId: "fake",
        customerId: "fake",
      }),
    );
    expect(response.status).toBe(200);
    expect(confirmTurn).toHaveBeenCalledWith(TURN_ID);
  });

  it("delegates to confirm_turn() when card is already closed/confirmed (concurrent confirmation)", async () => {
    openConversation.mockResolvedValue(null);
    confirmTurn.mockResolvedValue({ result: "already_confirmed", payment: { paymentId: "22222222-2222-4222-8222-222222222222" } });

    const response = await decide(
      "confirm",
      Promise.resolve({ id: TURN_ID }),
      confirmRequest({ expected: { balanceBeforePaise: 100_000, advanceBeforePaise: 0 } }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ result: "already_confirmed" });
    expect(confirmTurn).toHaveBeenCalledWith(TURN_ID);
  });
});

describe("Defect 2 — sign-in IP spoofing & account-level throttle", () => {
  beforeEach(() => {
    resetRateLimitsForTest();
    signInWithPassword.mockReset();
    mockHeaders.mockReset();
    redirect.mockClear();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    delete process.env.VERCEL;
  });

  it("ignores spoofed X-Forwarded-For and handles missing/multi-value headers safely", () => {
    const spoofed = new Headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" });
    expect(resolveTrustedClientIp(spoofed, false)).toBeNull();
    expect(resolveTrustedClientIp(spoofed, true)).toBeNull();
    expect(resolveTrustedClientIp(new Headers(), true)).toBeNull();

    const vercelMulti = new Headers({
      "x-forwarded-for": "9.9.9.9",
      "x-vercel-forwarded-for": "203.0.113.10, 10.0.0.1",
    });
    expect(resolveTrustedClientIp(vercelMulti, true)).toBe("203.0.113.10");
    expect(resolveTrustedClientIp(new Headers({ "x-vercel-forwarded-for": "not-an-ip" }), true)).toBeNull();
  });

  it("uses a high circuit-breaker for the shared demo account and clears only the caller's trusted IP on success", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T15:00:00Z"));
    process.env.VERCEL = "1";
    signInWithPassword.mockResolvedValue({ error: { status: 400, code: "invalid_credentials" } });

    const bad = new FormData();
    bad.set("password", "wrong-pass");

    // 9 failures from trusted IP A stay below the 10-failure per-IP limit and 100-failure account circuit-breaker.
    mockHeaders.mockResolvedValue(new Headers({ "x-vercel-forwarded-for": "203.0.113.10" }));
    for (let i = 1; i <= 9; i++) {
      expect(await signIn({ error: null }, bad)).toEqual({ error: "wrong" });
    }

    // Legitimate sign-in from IP A clears IP A's counter.
    signInWithPassword.mockResolvedValueOnce({ error: null });
    const good = new FormData();
    good.set("password", "demo-pass");
    await expect(signIn({ error: null }, good)).rejects.toThrow("NEXT_REDIRECT:/");

    // After successful login, IP A gets a fresh 10-attempt budget rather than locking out on the next typo.
    for (let i = 1; i <= 10; i++) {
      expect(await signIn({ error: null }, bad)).toEqual({ error: "wrong" });
    }
    expect(await signIn({ error: null }, bad)).toEqual({ error: "unavailable" });

    // A different legitimate user on trusted IP B is NOT locked out by IP A's failures.
    mockHeaders.mockResolvedValue(new Headers({ "x-vercel-forwarded-for": "203.0.113.20" }));
    signInWithPassword.mockResolvedValueOnce({ error: null });
    await expect(signIn({ error: null }, good)).rejects.toThrow("NEXT_REDIRECT:/");

    // After the 15-minute window expires, IP A recovers cleanly.
    vi.setSystemTime(new Date("2026-12-27T15:16:00Z"));
    mockHeaders.mockResolvedValue(new Headers({ "x-vercel-forwarded-for": "203.0.113.10" }));
    signInWithPassword.mockResolvedValueOnce({ error: null });
    await expect(signIn({ error: null }, good)).rejects.toThrow("NEXT_REDIRECT:/");
  });

  it("blocks extreme flooding across rotating spoofed IPs via the 100-failure account circuit-breaker", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T15:00:00Z"));
    signInWithPassword.mockResolvedValue({ error: { status: 400, code: "invalid_credentials" } });

    const form = new FormData();
    form.set("password", "wrong-pass");

    for (let i = 1; i <= 100; i++) {
      mockHeaders.mockResolvedValue(new Headers({ "x-forwarded-for": `198.51.100.${i}` }));
      expect(await signIn({ error: null }, form)).toEqual({ error: "wrong" });
    }
    expect(signInWithPassword).toHaveBeenCalledTimes(100);

    mockHeaders.mockResolvedValue(new Headers({ "x-forwarded-for": "203.0.113.99" }));
    expect(await signIn({ error: null }, form)).toEqual({ error: "unavailable" });
    expect(signInWithPassword).toHaveBeenCalledTimes(100);
  });
});
