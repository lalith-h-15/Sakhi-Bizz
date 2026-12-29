import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { patientFetch } from "@/lib/patient-fetch";

const page = () => new Response("<html>Bad gateway</html>", { status: 502 });
beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "performance"] }));
afterEach(() => void vi.useRealTimers());

async function run(fetch: () => Promise<Response>) {
  vi.stubGlobal("fetch", fetch);
  const reply = patientFetch("/api/transcribe", { method: "POST" }, 50_000);
  await vi.runAllTimersAsync();
  return reply;
}

it("waits while the server wakes up", async () => {
  const fetch = vi.fn<() => Promise<Response>>().mockResolvedValueOnce(page()).mockResolvedValueOnce(page()).mockResolvedValue(Response.json({ transcript: "Fatima paid 500" }));
  expect((await run(fetch)).body).toEqual({ transcript: "Fatima paid 500" });
  expect(fetch).toHaveBeenCalledTimes(3);
});

it("never repeats a request that the app has answered", async () => {
  const fetch = vi.fn(async () => Response.json({ error: "unavailable" }, { status: 502 }));
  expect((await run(fetch)).body).toEqual({ error: "unavailable" });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("gives up after a while", async () => {
  const fetch = vi.fn(async () => page());
  const reply = await run(fetch);
  expect(reply.body).toBeNull();
  expect(fetch.mock.calls.length).toBeGreaterThan(5);
  expect(fetch.mock.calls.length).toBeLessThan(20);
});
