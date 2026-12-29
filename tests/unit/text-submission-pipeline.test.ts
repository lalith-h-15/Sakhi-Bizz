import { beforeEach, describe, expect, it, vi } from "vitest";

const { currentUserId, understand, ledger, book, env } = vi.hoisted(() => ({
  book: { batchContext: vi.fn(), saveBatch: vi.fn(), confirmBatch: vi.fn() },
  currentUserId: vi.fn<() => Promise<string | null>>(),
  understand: vi.fn(),
  ledger: { openConversation: vi.fn(), paymentBook: vi.fn(), askQuestion: vi.fn(), proposeStep: vi.fn(), recordTurn: vi.fn(), confirmTurn: vi.fn(), correctTurn: vi.fn(), cancelTurn: vi.fn() },
  env: vi.fn(() => "test-gemini-key"),
}));
vi.mock("@/lib/supabase/server", () => ({ currentUserId }));
vi.mock("@/lib/gemini", () => ({ understand }));
vi.mock("@/lib/ledger", () => ledger);
vi.mock("@/lib/book", () => book);
vi.mock("@/lib/env", () => ({ env }));

import { POST as confirm } from "@/app/api/turns/[id]/confirm/route";
import { POST } from "@/app/api/turns/route";

const TURN = "33333333-3333-4333-8333-333333333333";
const TALK = "44444444-4444-4444-8444-444444444444";
const postTurn = (body: object) => POST(new Request("http://localhost/api/turns", { method: "POST", body: JSON.stringify(body) }));
const bookWith = (balancePaise: number) => [{ id: "m", name: "Meena", note: null, aliases: [], orders: [{ id: "o", item: "Blouse", balancePaise }], advancePaise: 0 }];
const paymentEvent = {
  type: "payment", customer_name: "Meena", customer_name_latin: null, item: null, amount_rupees: "200", advance_rupees: null,
  is_advance: false, day_said: null, due_said: null, category: null, purpose: "business", method: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  env.mockReturnValue("test-gemini-key");
  currentUserId.mockResolvedValue("user-1");
  ledger.openConversation.mockResolvedValue(null);
  ledger.paymentBook.mockResolvedValue(bookWith(50_000));
  ledger.recordTurn.mockResolvedValue(TURN);
  ledger.proposeStep.mockResolvedValue({ result: "proposed", card: { turnId: TURN, balanceBeforePaise: 50_000, advanceBeforePaise: 0 } });
  book.batchContext.mockResolvedValue({ today: "2026-12-29", batch: null, customers: [{ id: "m", name: "Meena", note: null, aliases: [], advancePaise: 0 }], orders: [], recent: [] });
  book.saveBatch.mockResolvedValue({ result: "saved", id: TALK, version: 1 });
  understand.mockResolvedValue({ ok: true, said: { events: [paymentEvent], otherOne: "none", unclear: [] } });
});

describe("text submission pipeline (voice & manual convergence)", () => {
  it.each(["typed", "voice"] as const)("routes valid %s text through the same extraction endpoint to review without saving", async (kind) => {
    const res = await postTurn({ text: "Meena paid 200", language: "en", kind });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ state: "pending_confirmation", card: { turnId: TURN } });
    expect(understand).toHaveBeenCalledTimes(1);
    expect(ledger.confirmTurn).not.toHaveBeenCalled();
    expect(book.confirmBatch).not.toHaveBeenCalled();
  });

  it("persists only after explicit confirmation with matching balance snapshot", async () => {
    ledger.openConversation.mockResolvedValue({ card: { turnId: TURN, balanceBeforePaise: 50_000, advanceBeforePaise: 0 } });
    ledger.confirmTurn.mockResolvedValue({ result: "confirmed", payment: { amountPaise: 20_000 } });
    const res = await confirm(
      new Request("http://localhost", { method: "POST", body: JSON.stringify({ expected: { balanceBeforePaise: 50_000, advanceBeforePaise: 0 } }) }),
      { params: Promise.resolve({ id: TURN }) },
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ result: "confirmed" });
    expect(ledger.confirmTurn).toHaveBeenCalledWith(TURN);
  });

  it("returns setup (500) with no partial save when GEMINI_API_KEY is missing", async () => {
    env.mockImplementation(() => { throw new Error("Missing setting: GEMINI_API_KEY"); });
    const res = await postTurn({ text: "Meena paid 200", language: "en", kind: "typed" });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "setup" });
    expect(understand).not.toHaveBeenCalled();
    expect(ledger.proposeStep).not.toHaveBeenCalled();
    expect(ledger.confirmTurn).not.toHaveBeenCalled();
  });

  it("distinguishes signed_out (401) from configuration setup failure", async () => {
    currentUserId.mockResolvedValue(null);
    const res = await postTurn({ text: "Meena paid 200", language: "en", kind: "voice" });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "signed_out" });
    expect(understand).not.toHaveBeenCalled();
  });

  it("distinguishes Supabase read/persistence failures (save_failed 500) from setup and extraction failures", async () => {
    ledger.paymentBook.mockRejectedValueOnce(new Error("supabase timeout"));
    const readFail = await postTurn({ text: "Meena paid 200", language: "en", kind: "typed" });
    expect(readFail.status).toBe(500);
    expect(await readFail.json()).toEqual({ error: "save_failed" });
    expect(understand).not.toHaveBeenCalled();

    ledger.paymentBook.mockResolvedValue(bookWith(50_000));
    ledger.proposeStep.mockRejectedValueOnce(new Error("db write failed"));
    const writeFail = await postTurn({ text: "Meena paid 200", language: "en", kind: "typed" });
    expect(writeFail.status).toBe(500);
    expect(await writeFail.json()).toEqual({ error: "save_failed" });
    expect(ledger.confirmTurn).not.toHaveBeenCalled();
  });

  it("handles Gemini setup (400/401/403/404) vs unavailable (502) safely without creating duplicates or exposing internals", async () => {
    understand.mockResolvedValueOnce({ ok: false, error: "setup" });
    const setupFail = await postTurn({ text: "Meena paid 200", language: "en", kind: "voice" });
    expect(setupFail.status).toBe(502);
    expect(await setupFail.json()).toEqual({ error: "setup" });
    expect(ledger.recordTurn).toHaveBeenCalledWith({ text: "Meena paid 200", language: "en", kind: "voice" }, "failed", "ai_setup");
    expect(ledger.proposeStep).not.toHaveBeenCalled();

    understand.mockResolvedValueOnce({ ok: false, error: "unavailable" });
    const aiFail = await postTurn({ text: "Meena paid 200", language: "en", kind: "typed" });
    expect(aiFail.status).toBe(502);
    expect(await aiFail.json()).toEqual({ error: "ai_failed" });
    expect(ledger.proposeStep).not.toHaveBeenCalled();
  });
});
