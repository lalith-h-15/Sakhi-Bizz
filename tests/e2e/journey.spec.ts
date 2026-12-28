import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { seed } from "./helpers";
import { FAKE } from "./ports.mjs";

// The 16 end-to-end scenarios of phase 5.3, in order. The app and the PostgreSQL server are real.
// Sarvam, Gemini and (unless E2E_SUPABASE_URL is set) Supabase sign-in are stand-ins.
// Every customer and amount is invented.

const SUPABASE = process.env.E2E_SUPABASE_URL ?? FAKE;
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const card = (page: Page) => page.locator(".confirm");
const facts = (page: Page) => card(page).locator("dd");

async function control(page: Page, options: Record<string, string> = {}): Promise<{ calls: unknown[]; aiCalls: unknown[] }> {
  return (await page.request.get(`${FAKE}/control?${new URLSearchParams({ mode: "ok", ...options })}`)).json();
}

/** Speaks: the browser records from a fake microphone, and the stand-in for Sarvam "hears" this text. */
async function speak(page: Page, text: string, options: Record<string, string> = {}) {
  await control(page, { transcript: text, ...options });
  await page.locator(".mic").click();
  await expect(page.locator('.mic[data-phase="listening"]')).toBeVisible();
  await page.waitForTimeout(800);
  await page.locator(".mic").click();
}
async function save(page: Page) {
  await button(page, "Confirm").click();
  await expect(page.locator(".saved")).toBeVisible();
}
async function today(page: Page) {
  await page.goto("/today");
  const [owed, received] = await page.locator(".amount").allTextContents();
  const rows = (await page.locator(".owed:not(.advances, .entries) li").allInnerTexts()).map((row) => row.replace(/\s+/g, " "));
  const advances = (await page.locator(".advances li").allInnerTexts()).map((row) => row.replace(/\s+/g, " "));
  await page.goto("/");
  return { owed, received, rows, advances };
}
const NOTHING = { owed: "₹8,100", received: "₹0", advances: [] };

/** Calls the database the way another device would, with that person's own session. */
async function as(request: APIRequestContext, who: "demo" | "other") {
  const headers = { apikey: "test-publishable-key" };
  const signIn = await request.post(`${SUPABASE}/auth/v1/token?grant_type=password`, { headers, data: { email: `${who}@example.com`, password: `${who}-pass` } });
  const { access_token } = await signIn.json();
  return async (name: string, data: object = {}) => {
    const reply = await request.post(`${SUPABASE}/rest/v1/rpc/${name}`, { headers: { ...headers, authorization: `Bearer ${access_token}` }, data });
    expect(reply.ok(), name).toBe(true);
    return reply.status() === 204 ? null : reply.json();
  };
}
async function payElsewhere(rpc: Awaited<ReturnType<typeof as>>, paise: number) {
  const meena = (await rpc("payment_book")).find((c: { name: string }) => c.name === "Meena");
  return rpc("propose_payment", { p_input_kind: "typed", p_language: "en", p_input_text: "x", p_customer_id: meena.id, p_order_id: meena.orders[0].id, p_amount_paise: paise });
}

test.beforeEach(async ({ page }) => {
  await control(page);
  await page.addInitScript(() => localStorage.setItem("sakhibiz-language", "en"));
  await seed();
  await page.goto("/");
  await page.getByLabel("Password").fill("demo-pass");
  await button(page, "Sign in").click();
  await expect(page.locator(".mic")).toBeVisible();
  await page.goto("/");
});

test("1. a partial payment", async ({ page }) => {
  await speak(page, "Meena paid 200 for blouse");
  await expect(facts(page)).toHaveText(["Blouse", "₹500", "₹300"]);
  expect(await today(page)).toMatchObject(NOTHING);
  await save(page);
  expect(await today(page)).toMatchObject({ owed: "₹7,900", received: "₹200", rows: expect.arrayContaining(["Meena Blouse ₹300 of ₹800"]) });
});

test("2. the rest of the balance", async ({ page }) => {
  await speak(page, "Meena paid 500 for blouse");
  await expect(facts(page)).toHaveText(["Blouse", "₹500", "₹0"]);
  await save(page);
  await expect(page.locator(".saved")).toContainText("Fully paid");
  const after = await today(page);
  expect(after).toMatchObject({ owed: "₹7,600", received: "₹500" });
  expect(after.rows.join()).not.toContain("Meena");
});

test("3. two customers with the same name", async ({ page }) => {
  await speak(page, "Lakshmi paid 500");
  await expect(page.locator(".ask")).toContainText("Which Lakshmi?");
  await expect(card(page)).toHaveCount(0);
  await button(page, /Jayanagar/).click();
  await expect(card(page)).toContainText("Jayanagar");
  await save(page);
  expect((await today(page)).rows).toEqual(expect.arrayContaining(["Lakshmi Jayanagar Churidar ₹500 of ₹1,500", "Lakshmi Gandhi Nagar Silk blouse ₹1,200 of ₹1,200"]));
});

test("4. an unclear amount", async ({ page }) => {
  await speak(page, "Meena paid for blouse");
  await expect(page.locator(".ask")).toContainText(/how much/i);
  await expect(card(page)).toHaveCount(0);
  expect(await today(page)).toMatchObject(NOTHING);
});

test("5. she corrects the card", async ({ page }) => {
  await speak(page, "Meena paid 200 for blouse");
  await expect(card(page)).toBeVisible();
  await speak(page, "Make it 300");
  await expect(card(page).locator(".amount")).toHaveText("₹300");
  await save(page);
  expect(await today(page)).toMatchObject({ owed: "₹7,800", received: "₹300" });
});

test("6. she cancels the card", async ({ page }) => {
  await speak(page, "Meena paid 200 for blouse");
  await button(page, "Cancel").click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByText("Cancelled.")).toContainText("Nothing was saved.");
  expect(await today(page)).toMatchObject(NOTHING);
});

test("7. she taps Confirm twice", async ({ page }) => {
  await speak(page, "Meena paid 200 for blouse");
  await button(page, "Confirm").evaluate((confirm: HTMLButtonElement) => {
    confirm.click();
    confirm.click();
  });
  await expect(page.locator(".saved")).toBeVisible();
  expect(await today(page)).toMatchObject({ owed: "₹7,900", received: "₹200" });
});

test("8. the same request arrives twice", async ({ page }) => {
  const said = { data: { text: "Meena paid 200 for blouse", language: "en", kind: "typed" } };
  const turns = await Promise.all([page.request.post("/api/turns", said), page.request.post("/api/turns", said)]);
  expect(turns.some((reply) => reply.ok())).toBe(true);
  await page.goto("/");
  await expect(card(page)).toHaveCount(1);
  expect(await today(page)).toMatchObject(NOTHING);

  const sent = page.waitForRequest("**/confirm");
  await save(page);
  const first = await sent;
  // The network delivers the same Confirm again, five times at once.
  const again = await Promise.all(Array.from({ length: 5 }, () => page.request.post(first.url(), { data: first.postDataJSON() })));
  for (const reply of again) expect((await reply.json()).result).toBe("already_confirmed");
  expect(await today(page)).toMatchObject({ owed: "₹7,900", received: "₹200" });
});

test("9. more than she is owed", async ({ page }) => {
  await speak(page, "Meena paid 5000 for blouse");
  await expect(page.locator(".question")).toContainText("₹500");
  await expect(card(page)).toHaveCount(0);
  expect(await today(page)).toMatchObject(NOTHING);
});

test("10. an advance", async ({ page }) => {
  await speak(page, "Meena paid 1000 advance");
  await expect(facts(page)).toHaveText(["Advance", "₹0", "₹1,000"]);
  await save(page);
  expect(await today(page)).toMatchObject({ owed: "₹8,100", received: "₹1,000", advances: ["Meena ₹1,000"] });
});

test("11. an advance is used for an order", async ({ page }) => {
  await speak(page, "Meena paid 1000 advance");
  await save(page);
  await speak(page, "Use Meena's advance for blouse");
  await expect(facts(page)).toHaveText(["Blouse", "₹500", "₹0", "₹1,000", "₹500"]);
  await save(page);
  // Money received does not change, because it was counted when it arrived.
  expect(await today(page)).toMatchObject({ owed: "₹7,600", received: "₹1,000", advances: ["Meena ₹500"] });
});

test("12. two payments for one order at the same moment", async ({ page, request }) => {
  const rpc = await as(request, "demo");
  const [a, b] = [await payElsewhere(rpc, 40_000), await payElsewhere(rpc, 40_000)];
  const send = (turnId: string) => page.request.post(`/api/turns/${turnId}/confirm`, { data: { expected: { balanceBeforePaise: 50_000, advanceBeforePaise: 0 } } });
  const replies = await Promise.all([send(a.turnId), send(b.turnId)]);
  expect((await Promise.all(replies.map(async (r) => (await r.json()).result))).toSorted()).toEqual(["confirmed", "over_balance"]);
  expect(await today(page)).toMatchObject({ owed: "₹7,700", received: "₹400" });
});

test("13. the balance changes while the card is open", async ({ page, request }) => {
  await speak(page, "Meena paid 200 for blouse");
  await expect(facts(page)).toHaveText(["Blouse", "₹500", "₹300"]);
  const rpc = await as(request, "demo");
  const elsewhere = await payElsewhere(rpc, 10_000);
  expect((await rpc("confirm_turn", { p_turn_id: elsewhere.turnId })).result).toBe("confirmed");

  await button(page, "Confirm").click();
  // Refused, and the card now shows the new figures. Nothing more was saved.
  await expect(facts(page)).toHaveText(["Blouse", "₹400", "₹200"]);
  await expect(card(page).locator(".notice")).toBeVisible();
  expect(await today(page)).toMatchObject({ owed: "₹8,000", received: "₹100" });
  await save(page);
  expect(await today(page)).toMatchObject({ owed: "₹7,800", received: "₹300" });
});

for (const ai of ["down", "busy", "bad"]) {
  test(`14. the AI fails (${ai})`, async ({ page }) => {
    await speak(page, "Meena paid 200 for blouse", { ai });
    await expect(page.locator(".notice")).toContainText("Nothing was saved.");
    await expect(card(page)).toHaveCount(0);
    expect(await today(page)).toMatchObject(NOTHING);
  });
}

test("15. the transcription fails", async ({ page }) => {
  await speak(page, "Meena paid 200 for blouse", { mode: "down" });
  await expect(page.locator(".notice")).toContainText("Nothing was saved.");
  await expect(card(page)).toHaveCount(0);
  expect((await control(page)).aiCalls).toHaveLength(0);
  expect(await today(page)).toMatchObject(NOTHING);
});

test("16. another person's records", async ({ page, request }) => {
  const rpc = await as(request, "other");
  await seed("22222222-2222-4222-8222-222222222222");
  const theirs = await payElsewhere(rpc, 20_000);
  for (const action of ["confirm", "correct", "cancel"]) {
    const reply = await page.request.post(`/api/turns/${theirs.turnId}/${action}`, { data: { expected: { balanceBeforePaise: 50_000, advanceBeforePaise: 0 } } });
    expect(reply.status(), action).toBe(404);
  }
  await speak(page, "Meena paid 200 for blouse");
  await save(page);
  // Hers changed, theirs did not, and their card still works for them.
  expect(await rpc("today_summary")).toMatchObject({ owedPaise: 810_000, receivedPaise: 0 });
  expect((await rpc("confirm_turn", { p_turn_id: theirs.turnId })).result).toBe("confirmed");
  expect(await today(page)).toMatchObject({ owed: "₹7,900", received: "₹200" });
});
