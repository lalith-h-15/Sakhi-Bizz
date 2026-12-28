// The ten sentences of phase 6.2, sent once each to the real Gemini. Ten requests, or up to twenty when Gemini
// is overloaded, because the app tries once more after a 503. It needs GEMINI_API_KEY in .env.local, never prints
// it, and does not touch the database.
import { existsSync } from "node:fs";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Said, SaidEvent } from "@/lib/events";
import { understand } from "@/lib/gemini";

let apiKey = "";
let stopped = false;
const times: number[] = [];
const statuses: number[] = [];
/** The model that really answered. Google can send requests for one model to a newer one. */
const models = new Set<string>();

beforeAll(() => {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  if (!apiKey) throw new Error("BLOCKED: GEMINI_API_KEY is missing from .env.local. Nothing was sent.");
  const real = globalThis.fetch;
  vi.stubGlobal("fetch", async (...args: Parameters<typeof fetch>) => {
    const response = await real(...args);
    statuses.push(response.status);
    const { modelVersion } = (await response.clone().json().catch(() => ({}))) as { modelVersion?: string };
    if (modelVersion) models.add(modelVersion);
    return response;
  });
});
afterAll(() => {
  const sorted = times.toSorted((a, b) => a - b);
  if (sorted.length > 0) console.info(`Requests: ${statuses.length}. Statuses: ${statuses.join(", ")}. Time in ms: median ${sorted[Math.floor(sorted.length / 2)]}, slowest ${sorted.at(-1)}. Model that answered: ${[...models].join(", ") || "none"}.`);
});

const one = (event: Partial<SaidEvent>) => ({ events: [expect.objectContaining(event)] });
const sentences: [string, (said: Said) => void][] = [
  ["Lakshmi paid me 500 rupees today for her blouse stitching.", (said) => expect(said).toMatchObject(one({ type: "payment", customer_name_latin: "Lakshmi", amount_rupees: "500" }))],
  ["Meera paid 300 rupees.", (said) => expect(said).toMatchObject(one({ type: "payment", customer_name_latin: "Meera", item: null, amount_rupees: "300" }))],
  ["Lakshmi gave me 200 rupees yesterday.", (said) => expect(said).toMatchObject(one({ type: "payment", customer_name_latin: "Lakshmi", amount_rupees: "200", day_said: "1 days ago" }))],
  // Without a number there may be no event at all, but never an amount.
  ["She paid the remaining amount.", (said) => expect(said.events.every((event) => event.customer_name === null && event.amount_rupees === null)).toBe(true)],
  ["A customer paid me 500 rupees.", (said) => expect(said).toMatchObject(one({ customer_name: null, amount_rupees: "500" }))],
  ["Lakshmi paid 500 and Meera paid 300.", (said) => expect(said.events.map((event) => event.amount_rupees)).toEqual(["500", "300"])],
  ["I received 500 rupees, but I don't know who sent it.", (said) => expect(said).toMatchObject(one({ customer_name: null, amount_rupees: "500" }))],
  ["I received money for two different orders.", (said) => expect(said.events.every((event) => event.amount_rupees === null)).toBe(true)],
  ["Cancel the payment I just entered.", (said) => expect(said.events.filter((event) => event.type === "payment" || event.type === "order_cancel")).toEqual([])],
  ["Lakshmi paid me some money, maybe four or five hundred.", (said) => expect(said.events.every((event) => event.amount_rupees === null)).toBe(true)],
];

// One after the other, to stay under the limit per minute. After a used-up limit nothing more is sent.
it.each(sentences)("%s", async (text, check) => {
  if (stopped) throw new Error("NOT TESTED: stopped after the limit was reached or the key was refused.");
  const started = performance.now();
  const result = await understand({ text, apiKey });
  times.push(Math.round(performance.now() - started));
  if (!result.ok) {
    stopped = result.error !== "unavailable";
    throw new Error(`NOT TESTED: Gemini gave no usable answer (${result.error}). The status is logged above.`);
  }
  console.info(`${text} → ${JSON.stringify(result.said)} (${times.at(-1)} ms)`);
  check(result.said);
});
