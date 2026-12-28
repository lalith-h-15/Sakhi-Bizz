import { beforeEach, describe, expect, it, vi } from "vitest";

const { currentUserId, understand, ledger, book } = vi.hoisted(() => ({
  book: { batchContext: vi.fn(), saveBatch: vi.fn(), confirmBatch: vi.fn() },
  currentUserId: vi.fn<() => Promise<string | null>>(),
  understand: vi.fn(),
  ledger: { openConversation: vi.fn(), paymentBook: vi.fn(), askQuestion: vi.fn(), proposeStep: vi.fn(), recordTurn: vi.fn(), confirmTurn: vi.fn(), correctTurn: vi.fn(), cancelTurn: vi.fn() },
}));
vi.mock("@/lib/supabase/server", () => ({ currentUserId }));
vi.mock("@/lib/gemini", () => ({ understand }));
vi.mock("@/lib/ledger", () => ledger);
vi.mock("@/lib/book", () => book);
vi.mock("@/lib/env", () => ({ env: () => "key" }));

import { POST as confirm } from "@/app/api/turns/[id]/confirm/route";
import { POST } from "@/app/api/turns/route";

const TURN = "33333333-3333-4333-8333-333333333333";
const send = (body: unknown) => POST(new Request("http://localhost/api/turns", { method: "POST", body: JSON.stringify(body) }));
const TALK = "44444444-4444-4444-8444-444444444444";
const bookWith = (balancePaise: number) => [{ id: "m", name: "Meena", note: null, aliases: [], orders: [{ id: "o", item: "Blouse", balancePaise }], advancePaise: 0 }];
const open = {
  id: TALK, version: 3, kind: "payment", customerId: "m", orderId: "o", item: null, amountPaise: 70_000, asAdvance: false, card: null,
  question: { ask: "too_much", name: "Meena", balancePaise: 50_000 },
  options: [{ show: { split: { item: "Blouse", orderPaise: 50_000, advancePaise: 20_000 } }, pick: { restAsAdvance: true } }],
};
const event = (changes: object) => ({
  type: "payment", customer_name: "Meena", customer_name_latin: null, item: null, amount_rupees: "200", advance_rupees: null, is_advance: false,
  day_said: null, due_said: null, category: null, purpose: "business", method: null, ...changes,
});
const said = { text: "Meena paid 200", language: "en", kind: "typed" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  currentUserId.mockResolvedValue("user-1");
  ledger.recordTurn.mockResolvedValue(TURN);
  ledger.openConversation.mockResolvedValue(null);
  ledger.askQuestion.mockResolvedValue({ result: "asked", id: TALK, version: 1 });
  ledger.paymentBook.mockResolvedValue(bookWith(50_000));
  understand.mockResolvedValue({ ok: true, said: { events: [event({})], otherOne: "none", unclear: [] } });
  book.batchContext.mockResolvedValue({ today: "2026-12-28", batch: null, customers: [{ id: "m", name: "Meena", note: null, aliases: [], advancePaise: 0 }], orders: [], recent: [] });
  book.saveBatch.mockResolvedValue({ result: "saved", id: TALK, version: 1 });
});

describe("POST /api/turns", () => {
  it.each([["unavailable", "ai_failed"], ["busy", "ai_busy"], ["setup", "setup"]])("AI %s proposes nothing", async (error, shown) => {
    understand.mockResolvedValue({ ok: false, error });
    const response = await send(said);
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: shown });
    expect(ledger.recordTurn).toHaveBeenCalledWith(said, "failed", `ai_${error}`);
    expect(ledger.proposeStep).not.toHaveBeenCalled();
  });

  it("refuses extra fields, wrong values and signed-out callers before asking the AI", async () => {
    for (const bad of [{ ...said, amountPaise: 1 }, { ...said, text: " " }, { ...said, text: "x".repeat(1001) }, { ...said, language: "fr" }, null]) {
      expect((await send(bad)).status).toBe(400);
    }
    expect((await send({ ...said, text: "x".repeat(9000) })).status).toBe(413);
    currentUserId.mockResolvedValue(null);
    expect((await send(said)).status).toBe(401);
    expect(understand).not.toHaveBeenCalled();
  });

  it("asks again when the balance dropped before the proposal was stored", async () => {
    ledger.proposeStep.mockResolvedValue({ result: "over_balance", balancePaise: 10_000 });
    ledger.paymentBook.mockResolvedValueOnce(bookWith(50_000)).mockResolvedValueOnce(bookWith(50_000)).mockResolvedValueOnce(bookWith(10_000));
    expect(await (await send(said)).json()).toMatchObject({
      state: "needs_clarification",
      question: { ask: "too_much", name: "Meena", balancePaise: 10_000 },
    });
  });

  it("never shows a card when the database refuses or fails", async () => {
    ledger.proposeStep.mockResolvedValue({ result: "not_found" });
    expect((await send(said)).status).toBe(409);
    expect(ledger.proposeStep).toHaveBeenCalledTimes(2);
    ledger.proposeStep.mockResolvedValue({ result: "bad_amount" });
    expect((await send(said)).status).toBe(500);
    ledger.proposeStep.mockRejectedValue(new Error("down"));
    expect((await send(said)).status).toBe(500);
  });
});

describe("the review list", () => {
  const hears = (events: object[], unclear: string[] = []) => understand.mockResolvedValue({ ok: true, said: { events, otherOne: "none", unclear } });

  it.each([
    ["two events", [event({}), event({ type: "expense", customer_name: null, item: "thread", category: "materials", amount_rupees: "50" })]],
    ["a new customer", [event({ customer_name: "Zoya" })]],
    ["another day", [event({ day_said: "1 days ago" })]],
    ["an order", [event({ type: "order", item: "blouse" })]],
  ])("%s goes on the list and proposes no single payment", async (_name, events) => {
    hears(events);
    const body = await (await send(said)).json();
    expect(body).toMatchObject({ state: "batch", batch: { id: TALK, version: 1 } });
    expect(body.batch.items).toHaveLength(events.length);
    expect(ledger.proposeStep).not.toHaveBeenCalled();
    expect(book.confirmBatch).not.toHaveBeenCalled();
  });

  it("says which part it did not understand, and that nothing is on the list", async () => {
    hears([], ["something about the cloth"]);
    expect(await (await send(said)).json()).toEqual({ state: "batch_aside", batch: null, unclear: ["something about the cloth"], full: false });
    expect(book.saveBatch).not.toHaveBeenCalled();
  });

  it("adds to the open list, and replaces the last words when she corrected them", async () => {
    const item = { id: TURN, said: "the old words", inputKind: "voice", picks: {}, forItem: null, event: {
      type: "payment", name: "Meena", latin: null, item: null, amountPaise: 99_900, isAdvance: false, on: "2026-12-28", dueOn: null, category: null, purpose: "business", method: null } };
    const context = { today: "2026-12-28", customers: [], orders: [], recent: [], batch: { id: TALK, version: 4, items: [item] } };
    book.batchContext.mockResolvedValue(context);
    await send(said);
    expect(book.saveBatch.mock.lastCall![2]).toHaveLength(2);
    await send({ ...said, again: true });
    expect(book.saveBatch.mock.lastCall![0]).toMatchObject({ id: TALK, version: 4 });
    expect(book.saveBatch.mock.lastCall![2].map(({ said: words }: { said: string }) => words)).toEqual(["Meena paid 200"]);
  });
});

describe("answering an open question", () => {
  beforeEach(() => void ledger.openConversation.mockResolvedValue(open));
  const tap = (changes = {}) => send({ choice: 0, step: { id: TALK, version: 3 }, language: "en", ...changes });

  it("reads the choice from the stored list, without the AI", async () => {
    ledger.proposeStep.mockResolvedValue({ result: "proposed", card: { turnId: TURN } });
    expect(await (await tap()).json()).toEqual({ state: "pending_confirmation", startedOver: false, card: { turnId: TURN } });
    const [input, place, draft, restAsAdvance] = ledger.proposeStep.mock.calls[0]!;
    expect(input.kind).toBe("tap");
    expect(place).toEqual({ open, restart: false });
    expect(draft).toMatchObject({ customerId: "m", orderId: "o", amountPaise: 70_000 });
    expect(restAsAdvance).toBe(true);
    expect(understand).not.toHaveBeenCalled();
  });

  it("refuses a choice that was not offered, or that belongs to an older question", async () => {
    for (const changes of [{ choice: 1 }, { step: { id: TALK, version: 2 } }, { step: { id: TURN, version: 3 } }]) {
      const response = await tap(changes);
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ error: "changed", open: { question: open.question } });
    }
    for (const bad of [{ choice: -1 }, { choice: 0.5 }, { customerId: "x" }, { text: "Meena" }]) expect((await tap(bad)).status).toBe(400);
    expect(ledger.proposeStep).not.toHaveBeenCalled();
  });

  it("never shows the browser the ids behind the choices", async () => {
    const text = await (await tap({ choice: 9 })).text();
    expect(text).not.toMatch(/pick|restAsAdvance|customerId/);
  });

  it("reads a bare amount without the AI, and sends anything else with the kind of question only", async () => {
    ledger.proposeStep.mockResolvedValue({ result: "proposed", card: { turnId: TURN } });
    await send({ ...said, text: "₹300" });
    expect(understand).not.toHaveBeenCalled();
    expect(ledger.proposeStep.mock.calls[0]![2]).toMatchObject({ amountPaise: 30_000 });
    await send({ ...said, text: "make it three hundred" });
    expect(understand.mock.calls).toEqual([[{ text: "make it three hundred", context: "amount", apiKey: "key", baseUrl: undefined }]]);
  });
});

describe("POST /api/turns/[id]/confirm", () => {
  const post = (id: string, body: object = { expected: { balanceBeforePaise: 50_000, advanceBeforePaise: 0 }, amountPaise: 1 }) =>
    confirm(new Request("http://localhost", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });

  it("passes on the turn id and ignores extra forged fields", async () => {
    ledger.openConversation.mockResolvedValue({ card: { turnId: TURN, balanceBeforePaise: 50_000, advanceBeforePaise: 0 } });
    ledger.confirmTurn.mockResolvedValue({ result: "not_pending" });
    await post(TURN);
    expect(ledger.confirmTurn.mock.calls).toEqual([[TURN]]);
  });

  it("refuses a missing snapshot, bad id and signed-out callers", async () => {
    expect((await post(TURN, { amountPaise: 1 })).status).toBe(400);
    expect((await post("1 or 1=1")).status).toBe(404);
    currentUserId.mockResolvedValue(null);
    expect((await post(TURN)).status).toBe(401);
    expect(ledger.confirmTurn).not.toHaveBeenCalled();
  });
});
