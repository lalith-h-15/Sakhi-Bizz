// Stands in for Supabase Auth, Sarvam and Gemini, so the tests need no keys and spend no credit.
// The database behind it is a real PostgreSQL server with the real migration.
import { createServer } from "node:http";
import { createSign, generateKeyPairSync } from "node:crypto";
import pg from "pg";
import { ALICE, asUser, BINDU, rpc, startPostgres } from "../db/postgres.mjs";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const kid = "test";
const other = { id: BINDU, aud: "authenticated", role: "authenticated", email: "other@example.com" };
const user = { id: "11111111-1111-4111-8111-111111111111", aud: "authenticated", role: "authenticated", email: "demo@example.com" };
let mode = "ok";
let ai = "ok";
let transcript = "";
let calls = [];
let aiCalls = [];

const database = await startPostgres(54_330);
const pool = new pg.Pool({ connectionString: database.url });
for (const id of [ALICE, BINDU]) await asUser(pool, id, (client) => rpc(client, "reset_demo"));
pool.on("error", () => {}); // The database closes first when the tests end.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    await pool.end();
    await database.stop();
    process.exit(0);
  });
}

/** Reads a few fixed English sentences, in place of the model. */
function pretendToUnderstand(text) {
  const find = (pattern) => pattern.exec(text)?.groups;
  const payment = find(/^(?<name>.+?) paid(?: (?<amount>\d+))?(?: (?<advance>advance))?(?: for (?<item>.+?))?\.?$/i);
  const use = find(/^use (?<name>\w+)'s advance(?: for (?<item>.+?))?\.?$/i);
  const answer = find(/^no, the other (?<name>\w+)$/i) ?? find(/^make it (?<amount>\d+)$/i) ?? find(/^yes$/i);
  const heard = payment ?? use ?? answer ?? (/^yes$/i.test(text) ? {} : null);
  const name = heard?.name && heard.name !== "She" ? heard.name : null;
  return {
    intent: payment ? "payment" : use ? "use_advance" : heard ? "answer" : "other",
    several_payments: false,
    is_advance: Boolean(payment?.advance),
    other_one: /the other/i.test(text) ? "customer" : "none",
    customer_name: name,
    customer_name_latin: name,
    order_item: heard?.item ?? null,
    amount_rupees: heard?.amount ?? null,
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
    res.end(JSON.stringify(body));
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
  if (url.pathname === "/auth/v1/token") {
    const { email, password } = JSON.parse(raw.toString());
    const who = email === other.email ? other : user;
    if (password === "unconfirmed") return send(400, { code: "email_not_confirmed", message: "Email not confirmed" });
    if (password !== (who === other ? "other-pass" : "demo-pass")) return send(400, { code: "invalid_credentials", message: "Invalid login credentials" });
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
    return send(200, { request_id: "r", transcript: transcript || `heard ${form.get("language_code")}` });
  }
  if (url.pathname === "/v1beta/models/gemini-3.5-flash:generateContent") {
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
    aiCalls.push({ key: req.headers["x-goog-api-key"], request });
    if (ai === "down") return send(503, {});
    if (ai === "busy") return send(429, {});
    const answer = pretendToUnderstand(request.contents[0].parts[0].text);
    const text = ai === "bad" ? JSON.stringify({ ...answer, balance: 0 }) : JSON.stringify(answer);
    if (ai === "empty") return send(200, { candidates: [] });
    if (ai === "garbage") return send(200, { candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{ text: "Sure! {" }] } }] });
    if (ai === "cut") return send(200, { candidates: [{ finishReason: "MAX_TOKENS", content: { role: "model", parts: [{ text }] } }] });
    return send(200, { candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{ text }] } }] });
  }
  if (url.pathname.startsWith("/rest/v1/rpc/")) {
    const claims = JSON.parse(Buffer.from(req.headers.authorization.split(".")[1], "base64url").toString());
    try {
      return send(200, await asUser(pool, claims.sub, (client) => rpc(client, url.pathname.slice(13), raw.length ? JSON.parse(raw.toString()) : {})));
    } catch (error) {
      return send(400, { code: error.code ?? "XX000", message: error.message });
    }
  }
  send(404, {});
}).listen(4010);
