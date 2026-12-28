// The ten sentences of phase 6.2, sent once each to the real Gemini. Ten requests, or up to twenty when Gemini
// is overloaded, because the app tries once more after a 503. It needs GEMINI_API_KEY in .env.local, never prints
// it, and does not touch the database.
import { existsSync } from "node:fs";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { extractPayment, type Extraction } from "@/lib/gemini";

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

const sentences: [string, Partial<Extraction>][] = [
  ["Lakshmi paid me 500 rupees today for her blouse stitching.", { intent: "payment", customer_name_latin: "Lakshmi", order_item: "blouse", amount_rupees: "500", several_payments: false }],
  ["Meera paid 300 rupees.", { intent: "payment", customer_name_latin: "Meera", order_item: null, amount_rupees: "300" }],
  ["Lakshmi gave me 200 rupees yesterday.", { intent: "payment", customer_name_latin: "Lakshmi", order_item: null, amount_rupees: "200" }],
  ["She paid the remaining amount.", { customer_name: null, amount_rupees: null }],
  ["A customer paid me 500 rupees.", { customer_name: null, amount_rupees: "500" }],
  ["Lakshmi paid 500 and Meera paid 300.", { several_payments: true }],
  ["I received 500 rupees, but I don't know who sent it.", { customer_name: null, amount_rupees: "500" }],
  ["I received money for two different orders.", { customer_name: null, amount_rupees: null }],
  ["Cancel the payment I just entered.", { intent: "other", customer_name: null, amount_rupees: null }],
  ["Lakshmi paid me some money, maybe four or five hundred.", { customer_name_latin: "Lakshmi", amount_rupees: null }],
];

// One after the other, to stay under the limit per minute. After a used-up limit nothing more is sent.
it.each(sentences)("%s", async (text, expected) => {
  if (stopped) throw new Error("NOT TESTED: stopped after the limit was reached or the key was refused.");
  const started = performance.now();
  const result = await extractPayment({ text, apiKey });
  times.push(Math.round(performance.now() - started));
  if (!result.ok) {
    stopped = result.error !== "unavailable";
    throw new Error(`NOT TESTED: Gemini gave no usable answer (${result.error}). The status is logged above.`);
  }
  console.info(`${text} → ${JSON.stringify(result.extraction)} (${times.at(-1)} ms)`);
  expect(result.extraction).toMatchObject(expected);
});
