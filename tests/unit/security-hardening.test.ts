import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmCard } from "@/components/confirm-card";
import { checkRateLimit, resetRateLimitsForTest } from "@/lib/rate-limit";
import { STRINGS } from "@/lib/strings";
import type { Card } from "@/lib/turn-types";
import nextConfig from "@/next.config";

const { currentUserId, resetDemo, confirmTurn, openConversation, paymentBook } = vi.hoisted(() => ({
  currentUserId: vi.fn<() => Promise<string | null>>(),
  resetDemo: vi.fn<() => Promise<void>>(),
  confirmTurn: vi.fn(),
  openConversation: vi.fn(),
  paymentBook: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ currentUserId }));
vi.mock("@/lib/ledger", () => ({
  resetDemo,
  confirmTurn,
  cancelTurn: vi.fn(),
  correctTurn: vi.fn(),
  openConversation,
  paymentBook,
  askQuestion: vi.fn(),
  proposeStep: vi.fn(),
  recordTurn: vi.fn(),
  cancelConversation: vi.fn(),
}));
vi.mock("@/lib/book", () => ({ batchContext: vi.fn() }));
vi.mock("@/lib/sarvam", () => ({ transcribe: vi.fn() }));
vi.mock("@/lib/gemini", () => ({ understand: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: () => "test-key" }));

import { POST as resetPost } from "@/app/api/demo/reset/route";
import { POST as transcribePost } from "@/app/api/transcribe/route";
import { POST as turnsPost } from "@/app/api/turns/route";
import { decide } from "@/lib/decide";

describe("SEC-01 safe error logging", () => {
  beforeEach(() => {
    resetRateLimitsForTest();
    currentUserId.mockReset();
    resetDemo.mockReset();
    confirmTurn.mockReset();
    openConversation.mockReset();
    paymentBook.mockReset();
    currentUserId.mockResolvedValue("user-sec-01");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("logs error name only and never the message in turns, decide, and reset", async () => {
    const secret = "Lakshmi paid 500 secret-token";
    openConversation.mockRejectedValue(new Error(secret));
    confirmTurn.mockRejectedValue(new Error(secret));
    resetDemo.mockRejectedValue(new Error(secret));

    const r1 = await turnsPost(
      new Request("http://localhost:3100/api/turns", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "hello", language: "en", kind: "typed" }),
      }),
    );
    const r2 = await decide(
      "confirm",
      Promise.resolve({ id: "11111111-1111-4111-8111-111111111111" }),
      new Request("http://localhost:3100/api/turns/11111111-1111-4111-8111-111111111111/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ expected: { balanceBeforePaise: 50_000, advanceBeforePaise: 0 } }),
      }),
    );
    const r3 = await resetPost();

    expect([r1.status, r2.status, r3.status]).toEqual([500, 500, 500]);
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).toContain('"name":"Error"');
    expect(logged).not.toContain("Lakshmi");
    expect(logged).not.toContain("secret-token");
  });
});

describe("SEC-02 CSP and rate limiting", () => {
  beforeEach(() => {
    resetRateLimitsForTest();
    currentUserId.mockReset();
  });

  it("publishes a baseline Content-Security-Policy header", async () => {
    const rules = await nextConfig.headers!();
    const csp = rules.flatMap((r) => r.headers).find((h) => h.key === "Content-Security-Policy")?.value ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("media-src 'self' blob:");
  });

  it("enforces fixed-window limits and resets after expiry", () => {
    expect(checkRateLimit("k", 2, 1000, 100)).toEqual({ ok: true });
    expect(checkRateLimit("k", 2, 1000, 200)).toEqual({ ok: true });
    expect(checkRateLimit("k", 2, 1000, 300)).toEqual({ ok: false, retryAfterSeconds: 1 });
    expect(checkRateLimit("other", 2, 1000, 300)).toEqual({ ok: true });
    expect(checkRateLimit("k", 2, 1000, 1200)).toEqual({ ok: true });
  });

  it("returns 429 with Retry-After on transcribe when rate limit is exceeded", async () => {
    currentUserId.mockResolvedValue("user-limit-audio");
    let last: Response | undefined;
    for (let i = 0; i < 31; i++) {
      last = await transcribePost(new Request("http://localhost:3100/api/transcribe", { method: "POST", body: "bad" }));
    }
    expect(last!.status).toBe(429);
    expect(last!.headers.get("Retry-After")).toMatch(/^\d+$/);
    expect(await last!.json()).toEqual({ error: "busy" });
  });

  it("returns 429 with Retry-After on turns when rate limit is exceeded", async () => {
    currentUserId.mockResolvedValue("user-limit-turns");
    let last: Response | undefined;
    for (let i = 0; i < 61; i++) {
      last = await turnsPost(new Request("http://localhost:3100/api/turns", { method: "POST", body: "bad" }));
    }
    expect(last!.status).toBe(429);
    expect(last!.headers.get("Retry-After")).toMatch(/^\d+$/);
    expect(await last!.json()).toEqual({ error: "ai_busy" });
  });
});

describe("OBS-01 stale confirmation card guard", () => {
  const baseCard: Card = {
    turnId: "11111111-1111-4111-8111-111111111111",
    kind: "payment",
    customerName: "Meena",
    customerNote: null,
    item: "Blouse",
    amountPaise: 40_000,
    orderPaise: 40_000,
    balanceBeforePaise: 20_000,
    balanceAfterPaise: -20_000,
    advanceBeforePaise: 0,
    advanceAfterPaise: 0,
  };

  it("disables Confirm and shows an alert when balance after payment is negative", () => {
    const html = renderToStaticMarkup(
      ConfirmCard({
        t: STRINGS.en,
        card: baseCard,
        busy: false,
        problem: null,
        onConfirm: () => {},
        onCorrect: () => {},
        onCancel: () => {},
      }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain(STRINGS.en.turnErrors.changed);
    expect(html).toMatch(/<button[^>]*class="primary big"[^>]*disabled=""/);
  });

  it("disables Confirm and shows an alert when advance after use is negative", () => {
    const html = renderToStaticMarkup(
      ConfirmCard({
        t: STRINGS.en,
        card: { ...baseCard, kind: "use_advance", balanceAfterPaise: 10_000, advanceBeforePaise: 10_000, advanceAfterPaise: -30_000 },
        busy: false,
        problem: null,
        onConfirm: () => {},
        onCorrect: () => {},
        onCancel: () => {},
      }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toMatch(/<button[^>]*class="primary big"[^>]*disabled=""/);
  });

  it("keeps Confirm enabled for valid non-negative proposals", () => {
    const html = renderToStaticMarkup(
      ConfirmCard({
        t: STRINGS.en,
        card: { ...baseCard, balanceBeforePaise: 50_000, balanceAfterPaise: 10_000 },
        busy: false,
        problem: null,
        onConfirm: () => {},
        onCorrect: () => {},
        onCancel: () => {},
      }),
    );
    expect(html).not.toContain('role="alert"');
    expect(html).not.toMatch(/<button[^>]*class="primary big"[^>]*disabled=""/);
  });
});
