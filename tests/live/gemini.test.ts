// Sends invented sentences to the real Gemini service. It needs GEMINI_API_KEY in .env.local
// or in the environment, and never prints it.
import { existsSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { asConversation, type Extraction, type SaidEvent } from "@/lib/events";
import { understand, type Context } from "@/lib/gemini";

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
  const result = await understand({ text, context, apiKey });
  if (!result.ok) throw new Error(`NOT TESTED: Gemini gave no usable answer (${result.error}). The status is logged above.`);
  console.info(text, "→", JSON.stringify(result.said));
  expect(asConversation(result.said)).toMatchObject(expected);
});

// Several events in one recording, in the three languages.
const FIVE: Partial<SaidEvent>[] = [
  { type: "payment", amount_rupees: "500" }, { type: "payment", amount_rupees: "1000" }, { type: "order", item: "blouse", amount_rupees: "800" },
  { type: "expense", category: "materials", amount_rupees: "200" }, { type: "payment", amount_rupees: "300" },
];
const several: [string, Partial<SaidEvent>[]][] = [
  ["Fatima paid 500. Lakshmi paid 1000. Meena ordered a blouse for 800. I spent 200 on materials. Fatima gave another 300.", FIVE],
  ["ಫಾತಿಮಾ ಐನೂರು ಕೊಟ್ಟರು. ಲಕ್ಷ್ಮಿ ಒಂದು ಸಾವಿರ ಕೊಟ್ಟರು. ಮೀನಾ ಎಂಟುನೂರಕ್ಕೆ ಬ್ಲೌಸ್ ಆರ್ಡರ್ ಮಾಡಿದರು. ನಾನು ಸಾಮಗ್ರಿಗೆ ಇನ್ನೂರು ಖರ್ಚು ಮಾಡಿದೆ. ಫಾತಿಮಾ ಮತ್ತೆ ಮುನ್ನೂರು ಕೊಟ್ಟರು.", FIVE],
  ["फ़ातिमा ने पाँच सौ दिए। लक्ष्मी ने एक हज़ार दिए। मीना ने आठ सौ का ब्लाउज़ ऑर्डर किया। मैंने सामान पर दो सौ ख़र्च किए। फ़ातिमा ने तीन सौ और दिए।", FIVE],
  ["Yesterday Asha paid 250 by PhonePe, and I bought vegetables for home for 90.", [{ type: "payment", amount_rupees: "250", day_said: "1 days ago", method: "upi" }, { type: "expense", amount_rupees: "90", purpose: "personal" }]],
  ["Meena ordered a saree for 1500 and gave 500 advance, she wants it in 3 days.", [{ type: "order", amount_rupees: "1500", advance_rupees: "500", due_said: "in 3 days" }]],
  ["I gave 200 back to Lakshmi because she cancelled the churidar.", [{ type: "refund", amount_rupees: "200" }]],
];
it.each(several)("%s", async (text, expected) => {
  const result = await understand({ text, apiKey });
  if (!result.ok) throw new Error(`NOT TESTED: Gemini gave no usable answer (${result.error}). The status is logged above.`);
  console.info(text, "→", JSON.stringify(result.said));
  for (const event of expected) expect(result.said.events).toContainEqual(expect.objectContaining(event));
});
