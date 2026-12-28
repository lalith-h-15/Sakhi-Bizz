import { beforeEach, expect, it, vi } from "vitest";

const { currentUserId, reverseTurn } = vi.hoisted(() => ({ currentUserId: vi.fn<() => Promise<string | null>>(), reverseTurn: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ currentUserId }));
vi.mock("@/lib/ledger", () => ({ reverseTurn, confirmTurn: vi.fn(), correctTurn: vi.fn(), cancelTurn: vi.fn(), openConversation: vi.fn() }));

import { POST } from "@/app/api/turns/[id]/reverse/route";

const TURN = "33333333-3333-4333-8333-333333333333";
const seen = { balanceBeforePaise: 20_000, advanceBeforePaise: 0 };
const send = (body: unknown, id = TURN) =>
  POST(new Request("http://localhost/x", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }), { params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  currentUserId.mockResolvedValue("user-1");
});

it.each([["reversed", 200], ["already_reversed", 200], ["stale", 409], ["advance_in_use", 409], ["not_found", 404]])("answers %s with %i", async (result, status) => {
  reverseTurn.mockResolvedValue({ result });
  const response = await send({ reason: "wrong_amount", expected: seen, amountPaise: 1 });
  expect(response.status).toBe(status);
  // Only the reason and the figures she saw go on. An amount from the browser does not.
  expect(reverseTurn).toHaveBeenCalledExactlyOnceWith(TURN, "wrong_amount", seen);
});

it("asks a signed-out visitor to sign in", async () => {
  currentUserId.mockResolvedValue(null);
  expect((await send({ reason: "mistake", expected: seen })).status).toBe(401);
  expect(reverseTurn).not.toHaveBeenCalled();
});

it.each([
  ["no body", ""],
  ["broken JSON", "{"],
  ["no reason", { expected: seen }],
  ["an unknown reason", { reason: "other", expected: seen }],
  ["no figures", { reason: "mistake" }],
  ["parts of a paisa", { reason: "mistake", expected: { ...seen, balanceBeforePaise: 0.5 } }],
  ["too much text", { reason: "mistake", expected: seen, more: "x".repeat(1_100) }],
])("refuses %s", async (_name, body) => {
  expect((await send(body)).status).toBe(400);
  expect(reverseTurn).not.toHaveBeenCalled();
});

it("refuses an id that is not an id", async () => {
  expect((await send({ reason: "mistake", expected: seen }, "1 or 1=1")).status).toBe(404);
  expect(reverseTurn).not.toHaveBeenCalled();
});

it("logs only the kind of error", async () => {
  reverseTurn.mockRejectedValue(new Error("Lakshmi 500"));
  expect((await send({ reason: "mistake", expected: seen })).status).toBe(500);
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("Lakshmi");
});
