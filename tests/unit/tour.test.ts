// Where she is in the guided tour, as kept on her phone.
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/turn-client", () => ({ BLOCKED_EVENT: "x", setVisitorMode: () => {} }));
import { readTour, STOPS } from "@/components/tour";
import { words } from "@/lib/words";

describe("the saved place", () => {
  it("resumes at the saved step and remembers finishing and skipping", () => {
    expect(readTour(JSON.stringify({ step: 4, open: true, finished: false, skipped: [2] }))).toEqual({ step: 4, open: true, finished: false, skipped: [2] });
    expect(readTour(JSON.stringify({ step: 10, open: false, finished: true, skipped: [] }))).toMatchObject({ finished: true, open: false });
  });
  it("starts closed at step 1 when nothing usable is saved", () => {
    for (const raw of [null, "", "nonsense", "{}", '{"step":11}', '{"step":0}']) expect(readTour(raw)).toMatchObject({ step: 1, open: false, finished: false });
  });
});

it("has ten steps, each with every part in all three languages", () => {
  expect(STOPS).toHaveLength(10);
  for (const language of ["en", "hi", "kn"] as const)
    for (let n = 1; n <= 10; n++)
      for (const part of ["title", "what", "why", "do", "after", "example"]) expect(words(language)(`t${n}_${part}` as Parameters<ReturnType<typeof words>>[0]).length).toBeGreaterThan(3);
});
