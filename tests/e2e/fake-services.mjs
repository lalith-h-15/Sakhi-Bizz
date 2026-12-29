// Stands in for Supabase Auth, Sarvam and Gemini, so the tests need no keys and spend no credit.
// The database behind it is a real PostgreSQL server with the real migration.
import { createServer } from "node:http";
import { createSign, generateKeyPairSync } from "node:crypto";
import pg from "pg";
import { ALICE, asUser, BINDU, CHITRA, rpc, startPostgres } from "../db/postgres.mjs";
import { DATABASE_PORT, FAKE_PORT } from "./ports.mjs";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const kid = "test";
const other = { id: BINDU, aud: "authenticated", role: "authenticated", email: "other@example.com" };
/** A member of a self-help group who may review what others share. */
const reviewer = { id: CHITRA, aud: "authenticated", role: "authenticated", email: "reviewer@example.com" };
const user = { id: "11111111-1111-4111-8111-111111111111", aud: "authenticated", role: "authenticated", email: "demo@example.com" };
let mode = "ok";
let ai = "ok";
let transcript = "";
let calls = [];
let aiCalls = [];

const database = await startPostgres(DATABASE_PORT);
const pool = new pg.Pool({ connectionString: database.url });
for (const id of [ALICE, BINDU]) await asUser(pool, id, (client) => rpc(client, "seed_test_data"));
await pool.query("insert into private.reviewers (user_id, name, group_name, code) values ($1, 'Chitra', 'Test group', 'CHITRA-1')", [CHITRA]);
pool.on("error", () => {}); // The database closes first when the tests end.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    await pool.end();
    await database.stop();
    process.exit(0);
  });
}

const EVENT = {
  type: "answer", customer_name: null, customer_name_latin: null, item: null, amount_rupees: null, advance_rupees: null,
  is_advance: false, day_said: null, due_said: null, category: null, purpose: "business", method: null, quantity: null,
};
/** Fixed sentences in Kannada and Hindi, with what a good model would report. */
const FIXED = {
  "ಮೀನಾ ಎಂಟುನೂರಕ್ಕೆ ಬ್ಲೌಸ್ ಆರ್ಡರ್ ಮಾಡಿ ಇನ್ನೂರು ಕೊಟ್ಟರು. ನಾನು ದಾರಕ್ಕೆ ನೂರು ಖರ್ಚು ಮಾಡಿದೆ.": [
    { type: "order", customer_name: "ಮೀನಾ", customer_name_latin: "Meena", item: "blouse", amount_rupees: "800", advance_rupees: "200" },
    { type: "expense", item: "thread", amount_rupees: "100", category: "materials" },
  ],
  "फ़ातिमा ने पाँच सौ दिए। लक्ष्मी ने आठ सौ का ब्लाउज़ ऑर्डर किया।": [
    { type: "payment", customer_name: "फ़ातिमा", customer_name_latin: "Fatima", amount_rupees: "500" },
    { type: "order", customer_name: "लक्ष्मी", customer_name_latin: "Lakshmi", item: "blouse", amount_rupees: "800" },
  ],
};

/** Reads a few fixed English sentences, in place of the model. */
function understandOne(text) {
  const find = (pattern) => pattern.exec(text)?.groups;
  const person = ({ name }) => (name && name !== "She" ? { customer_name: name, customer_name_latin: name } : {});
  const order = find(/^(?<name>.+?) ordered an? (?<item>.+?) for (?<amount>\d+)(?: and gave (?<advance>\d+))?$/i);
  if (order) return { type: "order", ...person(order), item: order.item, amount_rupees: order.amount, advance_rupees: order.advance ?? null };
  const several = find(/^(?<name>.+?) ordered (?<quantity>\d+) (?<item>[a-z ]+)$/i);
  if (several) return { type: "order", ...person(several), item: several.item, quantity: several.quantity };
  const spent = find(/^I spent (?<amount>\d+) on (?<item>.+?)(?<home> for home)?$/i);
  if (spent) return { type: "expense", item: spent.item, amount_rupees: spent.amount, category: /rent|electricity|transport/.exec(spent.item)?.[0] ?? "materials", purpose: spent.home ? "personal" : "business" };
  const refund = find(/^I gave (?<amount>\d+) back to (?<name>.+?)$/i);
  if (refund) return { type: "refund", ...person(refund), amount_rupees: refund.amount };
  const payment = find(/^(?<name>.+?) paid(?: (?<amount>\d+))?(?: (?<advance>advance))?(?: for (?<item>.+?))?(?<day> yesterday)?$/i);
  if (payment) return { type: "payment", ...person(payment), item: payment.item ?? null, amount_rupees: payment.amount ?? null, is_advance: Boolean(payment.advance), day_said: payment.day ? "1 days ago" : null };
  const use = find(/^use (?<name>\w+)'s advance(?: for (?<item>.+?))?$/i);
  if (use) return { type: "use_advance", ...person(use), item: use.item ?? null };
  const answer = find(/^no, the other (?<name>\w+)$/i) ?? find(/^make it (?<amount>\d+)$/i);
  if (answer) return { ...person(answer), amount_rupees: answer.amount ?? null };
  return /^yes$/i.test(text) ? {} : null;
}
function pretendToUnderstand(text) {
  const parts = text.split(/\.\s+|\.$/).map((part) => part.trim()).filter(Boolean);
  const heard = FIXED[text] ?? parts.map(understandOne);
  return {
    events: heard.filter(Boolean).map((event) => ({ ...EVENT, ...event })),
    other_one: /the other/i.test(text) ? "customer" : "none",
    // Small talk alone is nothing to ask about. Between real events it is.
    not_understood: heard.some(Boolean) ? parts.filter((_, n) => heard[n] === null) : [],
  };
}

function token(who) {
  const now = Math.floor(Date.now() / 1000);
  const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = `${part({ alg: "ES256", typ: "JWT", kid })}.${part({ sub: who.id, aud: who.aud, role: who.role, email: who.email, iat: now, exp: now + 3600 })}`;
  return `${body}.${createSign("SHA256").update(body).sign({ key: privateKey, dsaEncoding: "ieee-p1363" }, "base64url")}`;
}

createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks);
  const url = new URL(req.url, "http://x");
  const send = (status, body) => {
    res.writeHead(status, { "content-type": "application/json", "x-supabase-api-version": "2024-01-01" });
    res.end(body === undefined ? undefined : JSON.stringify(body));
  };
  if (url.pathname === "/health") return send(200, {});
  if (url.pathname === "/control") {
    mode = url.searchParams.get("mode") ?? mode;
    ai = url.searchParams.get("ai") ?? "ok";
    transcript = url.searchParams.get("transcript") ?? "";
    const seen = { calls, aiCalls };
    calls = [];
    aiCalls = [];
    return send(200, seen);
  }
  if (url.pathname === "/auth/v1/.well-known/jwks.json") {
    return send(200, { keys: [{ ...publicKey.export({ format: "jwk" }), kid, alg: "ES256", use: "sig", key_ops: ["verify"] }] });
  }
  if (url.pathname === "/auth/v1/logout") return send(204, undefined);
  if (url.pathname === "/auth/v1/token") {
    const { email, password } = JSON.parse(raw.toString());
    const who = [other, reviewer].find((one) => one.email === email) ?? user;
    if (password === "unconfirmed") return send(400, { code: "email_not_confirmed", message: "Email not confirmed" });
    if (password !== (who === user ? "demo-pass" : "other-pass")) return send(400, { code: "invalid_credentials", message: "Invalid login credentials" });
    return send(200, { access_token: token(who), token_type: "bearer", expires_in: 3600, refresh_token: "r", user: who });
  }
  if (url.pathname === "/speech-to-text") {
    const form = await new Response(raw, { headers: { "content-type": req.headers["content-type"] } }).formData();
    const file = form.get("file");
    calls.push({
      key: req.headers["api-subscription-key"],
      language: form.get("language_code"),
      type: file.type,
      name: file.name,
      audio: Buffer.from(await file.arrayBuffer()).toString("base64"),
    });
    await new Promise((resolve) => setTimeout(resolve, 400));
    if (mode === "down") return send(503, {});
    // Like the real service: the plain type only. And a phone whose own format is refused altogether.
    if (file.type.includes(";") || (mode === "wav-only" && file.type !== "audio/wav")) return send(400, { error: { message: "Invalid file type" } });
    return send(200, { request_id: "r", transcript: transcript || `heard ${form.get("language_code")}` });
  }
  const model = /^\/v1beta\/models\/(gemini-3\.5-flash(?:-lite)?):generateContent$/.exec(url.pathname)?.[1];
  if (model) {
    const request = JSON.parse(raw.toString());
    const gen = request.generationConfig;
    const schema = gen?.responseJsonSchema;
    const validShape =
      gen &&
      !("responseFormat" in gen) &&
      !("responseSchema" in gen) &&
      gen.responseMimeType === "application/json" &&
      schema?.type === "object" &&
      schema?.additionalProperties === false &&
      Array.isArray(schema?.required) &&
      schema.required.length > 0;
    if (!validShape) return send(400, { error: { status: "INVALID_ARGUMENT", message: "Invalid generationConfig shape" } });
    aiCalls.push({ key: req.headers["x-goog-api-key"], model, request });
    if (ai === "down") return send(503, {});
    if (ai === "busy" || (ai === "first-busy" && model === "gemini-3.5-flash")) return send(429, {});
    // A photo or PDF: the stand-in has read this bill.
    if (request.contents[0].parts[0].inlineData) {
      const bill = { is_bill: true, total_rupees: "850", bill_date: null, seller: "Priya Textiles", bought: "lining cloth", category: "materials" };
      return send(200, { candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{ text: JSON.stringify(ai === "no-bill" ? { ...bill, is_bill: false } : bill) }] } }] });
    }
    const answer = pretendToUnderstand(request.contents[0].parts[0].text);
    const text = ai === "bad" ? JSON.stringify({ ...answer, balance: 0 }) : JSON.stringify(answer);
    if (ai === "empty") return send(200, { candidates: [] });
    if (ai === "garbage") return send(200, { candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{ text: "Sure! {" }] } }] });
    if (ai === "cut") return send(200, { candidates: [{ finishReason: "MAX_TOKENS", content: { role: "model", parts: [{ text }] } }] });
    return send(200, { candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{ text }] } }] });
  }
  // Like the real one, which refuses visitors who are not signed in.
  if (url.pathname === "/rest/v1/statement_rows") return send(401, { code: "42501", message: "permission denied for table statement_rows" });
  if (url.pathname.startsWith("/rest/v1/rpc/")) {
    const name = url.pathname.slice(13);
    const input = raw.length ? JSON.parse(raw.toString()) : {};
    const signed = (req.headers.authorization ?? "").split(".")[1];
    const claims = signed && JSON.parse(Buffer.from(signed, "base64url").toString());
    try {
      // Someone who only checks a passport is not signed in, and has the rights of a visitor.
      return send(200, await asUser(pool, claims?.sub ?? null, (client) => rpc(client, name, input)));
    } catch (error) {
      return send(400, { code: error.code ?? "XX000", message: error.message });
    }
  }
  send(404, {});
}).listen(FAKE_PORT);
