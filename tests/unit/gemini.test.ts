import { beforeEach, describe, expect, it, vi } from "vitest";
import { extractPayment } from "@/lib/gemini";

const answer = {
  intent: "payment",
  several_payments: false,
  is_advance: false,
  other_one: "none",
  customer_name: "ಮೀನಾ",
  customer_name_latin: "Meena",
  order_item: "blouse",
  amount_rupees: "200",
};
const input = { text: "ಮೀನಾ 200 ಕೊಟ್ಟರು", apiKey: "secret-key" };

function stubFetch(reply: () => Promise<Response>) {
  const mock = vi.fn<typeof fetch>(reply);
  vi.stubGlobal("fetch", mock);
  return mock;
}
const says = (text: string, finishReason = "STOP") => async () =>
  Response.json({ candidates: [{ finishReason, content: { parts: [{ text: "thinking", thought: true }, { text }] } }] });

describe("extractPayment", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

  it("asks gemini-3.5-flash for structured output and returns the checked answer", async () => {
    const mock = stubFetch(says(JSON.stringify(answer)));
    expect(await extractPayment(input)).toEqual({ ok: true, extraction: answer });
    const [url, init] = mock.mock.calls[0]!;
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent");
    expect(init!.headers).toMatchObject({ "x-goog-api-key": "secret-key" });
    const body = JSON.parse(init!.body as string);
    expect(body.contents[0].parts[0].text).toBe(input.text);
    expect(body.generationConfig).toMatchObject({
      thinkingConfig: { thinkingLevel: "LOW" },
      responseMimeType: "application/json",
      responseJsonSchema: { type: "object", additionalProperties: false, required: Object.keys(answer) },
    });
    expect(body.generationConfig).not.toHaveProperty("responseFormat");
    expect(body.generationConfig).not.toHaveProperty("responseSchema");
  });

  it.each([
    ["not JSON", "Sure! Meena paid 200"],
    ["a missing field", JSON.stringify({ ...answer, amount_rupees: undefined })],
    ["an extra field, such as a balance or an id", JSON.stringify({ ...answer, balance: "300" })],
    ["an unknown intent", JSON.stringify({ ...answer, intent: "refund" })],
    ["a number instead of text", JSON.stringify({ ...answer, amount_rupees: 200 })],
    ["a negative amount", JSON.stringify({ ...answer, amount_rupees: "-200" })],
    ["words as an amount", JSON.stringify({ ...answer, amount_rupees: "two hundred" })],
    ["a very long name", JSON.stringify({ ...answer, customer_name: "x".repeat(81) })],
    ["null", "null"],
  ])("refuses %s", async (_name, text) => {
    stubFetch(says(text));
    expect(await extractPayment(input)).toEqual({ ok: false, error: "unavailable" });
  });

  it("refuses an answer that was cut off or blocked", async () => {
    stubFetch(says(JSON.stringify(answer), "MAX_TOKENS"));
    expect(await extractPayment(input)).toEqual({ ok: false, error: "unavailable" });
    stubFetch(async () => Response.json({ promptFeedback: { blockReason: "OTHER" } }));
    expect(await extractPayment(input)).toEqual({ ok: false, error: "unavailable" });
  });

  it.each([[400, "setup"], [403, "setup"], [404, "setup"], [429, "busy"], [500, "unavailable"], [503, "unavailable"]])(
    "maps status %i to %s and logs neither her words nor the key",
    async (status, error) => {
      stubFetch(async () => Response.json({ error: { message: input.text } }, { status }));
      expect(await extractPayment(input)).toEqual({ ok: false, error });
      const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
      expect(logged).toContain(String(status));
      expect(logged).not.toMatch(/ಮೀನಾ|secret-key/);
    },
  );

  it("tries once more when Gemini is overloaded, and only then", async () => {
    let calls = 0;
    const mock = stubFetch(async () => (++calls === 1 ? Response.json({}, { status: 503 }) : says(JSON.stringify(answer))()));
    expect(await extractPayment(input)).toEqual({ ok: true, extraction: answer });
    expect(mock).toHaveBeenCalledTimes(2);
    for (const [status, times] of [[503, 2], [500, 1], [429, 1], [400, 1]] as const) {
      const again = stubFetch(async () => Response.json({}, { status }));
      expect((await extractPayment(input)).ok).toBe(false);
      expect(again).toHaveBeenCalledTimes(times);
    }
    const late = stubFetch(async () => Promise.reject(new DOMException("late", "TimeoutError")));
    expect((await extractPayment(input)).ok).toBe(false);
    expect(late).toHaveBeenCalledTimes(1);
  }, 15_000);

  it("tells the model only which kind of question is open", async () => {
    const instructions = async (context?: "nothing" | "customer" | "change") => {
      const mock = stubFetch(says(JSON.stringify(answer)));
      await extractPayment({ ...input, context });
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
    expect(await extractPayment(input)).toEqual({ ok: false, error: "unavailable" });
    expect(timeout).toHaveBeenCalledWith(20_000);
    stubFetch(async () => Promise.reject(new TypeError("fetch failed")));
    expect(await extractPayment(input)).toEqual({ ok: false, error: "unavailable" });
  });

  it("never sends her words to another address", async () => {
    const mock = stubFetch(says(JSON.stringify(answer)));
    expect(await extractPayment({ ...input, baseUrl: "https://evil.example.com" })).toEqual({ ok: false, error: "setup" });
    expect(mock).not.toHaveBeenCalled();
  });
});
