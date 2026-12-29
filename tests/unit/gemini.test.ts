import { beforeEach, describe, expect, it, vi } from "vitest";
import { understand } from "@/lib/gemini";

const event = {
  type: "payment", customer_name: "ಮೀನಾ", customer_name_latin: "Meena", item: "blouse", amount_rupees: "200", advance_rupees: null,
  is_advance: false, day_said: null, due_said: null, category: null, purpose: "business", method: null, quantity: null,
};
const answer = { events: [event], other_one: "none", not_understood: [] };
const said = { events: [event], otherOne: "none", unclear: [] };
const withEvent = (changes: object) => JSON.stringify({ ...answer, events: [{ ...event, ...changes }] });
const input = { text: "ಮೀನಾ 200 ಕೊಟ್ಟರು", apiKey: "secret-key" };

function stubFetch(reply: () => Promise<Response>) {
  const mock = vi.fn<typeof fetch>(reply);
  vi.stubGlobal("fetch", mock);
  return mock;
}
const says = (text: string, finishReason = "STOP") => async () =>
  Response.json({ candidates: [{ finishReason, content: { parts: [{ text: "thinking", thought: true }, { text }] } }] });

describe("understand", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

  it("asks gemini-3.5-flash for structured output and returns the checked answer", async () => {
    const mock = stubFetch(says(JSON.stringify(answer)));
    expect(await understand(input)).toEqual({ ok: true, said });
    const [url, init] = mock.mock.calls[0]!;
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent");
    expect(init!.headers).toMatchObject({ "x-goog-api-key": "secret-key" });
    const body = JSON.parse(init!.body as string);
    expect(body.contents[0].parts[0].text).toBe(input.text);
    expect(body.generationConfig).toMatchObject({
      thinkingConfig: { thinkingLevel: "LOW" },
      responseMimeType: "application/json",
      responseJsonSchema: { type: "object", required: Object.keys(answer) },
    });
    const schema = body.generationConfig.responseJsonSchema;
    expect(schema).not.toHaveProperty("additionalProperties");
    expect(schema.properties.events).not.toHaveProperty("maxItems");
    expect(schema.properties.events.items).not.toHaveProperty("additionalProperties");
    expect(schema.properties.events.items.properties.category).not.toHaveProperty("enum");
    expect(schema.properties.events.items.properties.method).not.toHaveProperty("enum");
    expect(schema.properties.not_understood).not.toHaveProperty("maxItems");
    expect(body).not.toHaveProperty("store");
    expect(body.generationConfig).not.toHaveProperty("frequencyPenalty");
    expect(body.generationConfig).not.toHaveProperty("presencePenalty");
    expect(body.generationConfig).not.toHaveProperty("temperature");
    expect(body.generationConfig).not.toHaveProperty("topP");
    expect(body.generationConfig).not.toHaveProperty("topK");
    expect(body.generationConfig).not.toHaveProperty("responseFormat");
    expect(body.generationConfig).not.toHaveProperty("responseSchema");
  });

  it.each([
    ["not JSON", "Sure! Meena paid 200"],
    ["a missing field", withEvent({ amount_rupees: undefined })],
    ["an extra field, such as a balance or an id", withEvent({ balance: "300" })],
    ["an extra field beside the events", JSON.stringify({ ...answer, balance: "300" })],
    ["an unknown type", withEvent({ type: "loan" })],
    ["a number instead of text", withEvent({ amount_rupees: 200 })],
    ["a negative amount", withEvent({ amount_rupees: "-200" })],
    ["words as an amount", withEvent({ amount_rupees: "two hundred" })],
    ["a very long name", withEvent({ customer_name: "x".repeat(81) })],
    ["more events than anyone says", JSON.stringify({ ...answer, events: Array.from({ length: 21 }, () => event) })],
    ["null", "null"],
  ])("refuses %s", async (_name, text) => {
    stubFetch(says(text));
    expect(await understand(input)).toEqual({ ok: false, error: "unavailable" });
  });

  it("refuses an answer that was cut off or blocked", async () => {
    stubFetch(says(JSON.stringify(answer), "MAX_TOKENS"));
    expect(await understand(input)).toEqual({ ok: false, error: "unavailable" });
    stubFetch(async () => Response.json({ promptFeedback: { blockReason: "OTHER" } }));
    expect(await understand(input)).toEqual({ ok: false, error: "unavailable" });
  });

  it.each([[400, "setup"], [403, "setup"], [404, "setup"], [429, "busy"], [500, "unavailable"], [503, "unavailable"]])(
    "maps status %i to %s and logs neither her words nor the key",
    async (status, error) => {
      stubFetch(async () => Response.json({ error: { status: "INVALID_ARGUMENT", message: input.text, details: [{ reason: "API_KEY_INVALID" }] } }, { status }));
      expect(await understand(input)).toEqual({ ok: false, error });
      const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
      expect(logged).toContain(String(status));
      expect(logged).toContain("INVALID_ARGUMENT");
      expect(logged).toContain("API_KEY_INVALID");
      expect(logged).not.toMatch(/ಮೀನಾ|secret-key/);
    },
  );

  it("keeps the good events when one is broken, and says that something is missing", async () => {
    stubFetch(says(JSON.stringify({ ...answer, events: [event, { ...event, amount_rupees: "five hundred" }], not_understood: ["and the other thing", " "] })));
    expect(await understand(input)).toEqual({ ok: true, said: { events: [event], otherOne: "none", unclear: ["and the other thing", "…"] } });
  });

  it("asks the second model once when the first cannot answer, and never when the key is wrong", async () => {
    const model = (call: Parameters<typeof fetch>) => /models\/(.+):/.exec(String(call[0]))![1];
    let calls = 0;
    const mock = stubFetch(async () => (++calls === 1 ? Response.json({}, { status: 503 }) : says(JSON.stringify(answer))()));
    expect(await understand(input)).toEqual({ ok: true, said });
    expect(mock.mock.calls.map(model)).toEqual(["gemini-3.5-flash", "gemini-3.5-flash-lite"]);
    for (const [status, times] of [[503, 2], [500, 2], [429, 2], [404, 2], [400, 1], [401, 1], [403, 1]] as const) {
      const again = stubFetch(async () => Response.json({}, { status }));
      expect((await understand(input)).ok).toBe(false);
      expect(again).toHaveBeenCalledTimes(times);
    }
    const late = stubFetch(async () => Promise.reject(new DOMException("late", "TimeoutError")));
    expect((await understand(input)).ok).toBe(false);
    expect(late).toHaveBeenCalledTimes(2);
  }, 15_000);

  it("tells the model only which kind of question is open", async () => {
    const instructions = async (context?: "nothing" | "customer" | "change") => {
      const mock = stubFetch(says(JSON.stringify(answer)));
      await understand({ ...input, context });
      const body = JSON.parse(mock.mock.calls[0]![1]!.body as string);
      expect(body.contents).toEqual([{ role: "user", parts: [{ text: input.text }] }]);
      return body.systemInstruction.parts[0].text as string;
    };
    expect(await instructions()).toContain("No question is open");
    expect(await instructions("customer")).toContain("She was just asked which customer");
    expect(await instructions("change")).toContain("may be correcting");
  });

  it("gives up when Gemini does not answer in time or is unreachable", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    stubFetch(async () => Promise.reject(new DOMException("late", "TimeoutError")));
    expect(await understand(input)).toEqual({ ok: false, error: "unavailable" });
    expect(timeout.mock.calls).toEqual([[20_000], [18_000]]);
    stubFetch(async () => Promise.reject(new TypeError("fetch failed")));
    expect(await understand(input)).toEqual({ ok: false, error: "unavailable" });
  });

  it("never sends her words to another address", async () => {
    const mock = stubFetch(says(JSON.stringify(answer)));
    expect(await understand({ ...input, baseUrl: "https://evil.example.com" })).toEqual({ ok: false, error: "setup" });
    expect(mock).not.toHaveBeenCalled();
  });
});
