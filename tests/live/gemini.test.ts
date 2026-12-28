// Sends invented sentences to the real Gemini service. It needs GEMINI_API_KEY in .env.local
// or in the environment, and never prints it.
import { existsSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { extractPayment, type Context, type Extraction } from "@/lib/gemini";

let apiKey = "";
beforeAll(() => {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  if (!apiKey) throw new Error("GEMINI_API_KEY is missing. Put it in .env.local. Nothing was sent.");
});

const sentences: [string, Context, Partial<Extraction>][] = [
  ["Meena paid two hundred rupees for the blouse", "nothing", { intent: "payment", customer_name_latin: "Meena", order_item: "blouse", amount_rupees: "200", is_advance: false }],
  ["ಮೀನಾ ಬ್ಲೌಸ್‌ಗೆ ಇನ್ನೂರು ರೂಪಾಯಿ ಕೊಟ್ಟರು", "nothing", { intent: "payment", customer_name: "ಮೀನಾ", order_item: "blouse", amount_rupees: "200" }],
  ["फ़ातिमा ने lehenga के लिए डेढ़ हज़ार rupees दिए", "nothing", { intent: "payment", order_item: "lehenga", amount_rupees: "1500" }],
  ["ಮೀನಾ ಒಂದು ಸಾವಿರ advance ಕೊಟ್ಟರು", "nothing", { intent: "payment", customer_name: "ಮೀನಾ", order_item: null, amount_rupees: "1000", is_advance: true }],
  ["मीना का एडवांस ब्लाउज़ में लगा दो", "nothing", { intent: "use_advance", customer_name: "मीना", order_item: "blouse", amount_rupees: null }],
  ["No, the other Lakshmi", "change", { intent: "answer", customer_name: "Lakshmi", other_one: "customer", amount_rupees: null }],
  ["ಇಲ್ಲ, ಮುನ್ನೂರು ಮಾಡಿ", "change", { intent: "answer", customer_name: null, amount_rupees: "300" }],
  ["Meena will pay 500 tomorrow", "nothing", { intent: "other" }],
];

// One after the other, to stay under the limit per minute.
it.each(sentences)("%s", async (text, context, expected) => {
  const result = await extractPayment({ text, context, apiKey });
  if (!result.ok) throw new Error(`NOT TESTED: Gemini gave no usable answer (${result.error}). The status is logged above.`);
  console.info(text, "→", JSON.stringify(result.extraction));
  expect(result.extraction).toMatchObject(expected);
});
