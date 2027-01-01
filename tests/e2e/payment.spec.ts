import { expect, test, type Page } from "@playwright/test";
import { seed } from "./helpers";
import { sql } from "./database";
import { APP, FAKE } from "./ports.mjs";

// The whole journey in a browser. The database is a real PostgreSQL server.
// Sarvam, Gemini and Supabase sign-in are stand-ins, so understanding real speech is not tested here.

type AiCall = { key: string; request: { contents: { parts: { text: string }[] }[] } };

async function control(page: Page, options: Record<string, string> = {}): Promise<{ aiCalls: AiCall[] }> {
  return (await page.request.get(`${FAKE}/control?${new URLSearchParams({ mode: "ok", ...options })}`)).json();
}

async function say(page: Page, text: string) {
  const open = page.getByRole("button", { name: "Type instead" });
  if (await open.isVisible()) await open.click();
  await page.getByLabel("Type instead").fill(text);
  await page.getByRole("button", { name: "Use this text" }).click();
}

const confirmCard = (page: Page) => page.locator(".confirm");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** What Today shows, read from a fresh page. */
async function today(page: Page) {
  await page.goto("/today");
  const [owed, received] = await page.locator(".amount").allTextContents();
  return { owed, received, rows: await page.locator(".owed li").allInnerTexts() };
}

const START = { owed: "₹8,100", received: "₹0" };

test.beforeEach(async ({ page }) => {
  await control(page);
  await page.addInitScript(() => localStorage.getItem("sakhibiz-language") ?? localStorage.setItem("sakhibiz-language", "en"));
  await seed();
  await page.goto("/");
  await page.getByLabel("Password").fill("demo-pass");
  await button(page, "Sign in").click();
  await expect(page.locator(".mic")).toBeVisible();
  expect(await today(page)).toMatchObject(START);
  await page.goto("/");
});

test("spoken payment: card, confirm, saved once, and Today changes", async ({ page }) => {
  await control(page, { transcript: "Meena paid 200 for blouse" });
  await page.locator(".mic").click();
  await page.waitForTimeout(900);
  await page.locator(".mic").click();

  const card = confirmCard(page);
  await expect(card).toContainText("Meena");
  await expect(card.locator(".amount")).toHaveText("₹200");
  await expect(card.locator("dd")).toHaveText(["Blouse", "₹500", "₹300"]);
  await expect(button(page, "Confirm")).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: "test-results/card.png" });

  await button(page, "Confirm").click();
  await expect(page.locator(".saved")).toContainText("Still owes ₹300");
  await page.getByRole("link", { name: "See Today" }).click();
  await expect(page.locator(".received .amount")).toHaveText("₹200");
  await expect(page.locator(".total .amount")).toHaveText("₹7,900");
  await page.screenshot({ path: "test-results/today.png", fullPage: true });
});

test("a card alone saves nothing", async ({ page }) => {
  await say(page, "Meena paid 200");
  await expect(confirmCard(page)).toBeVisible();
  expect(await today(page)).toMatchObject(START);
});

test("a double tap on Confirm saves one payment", async ({ page }) => {
  await say(page, "Meena paid 200");
  await button(page, "Confirm").evaluate((element: HTMLButtonElement) => {
    element.click();
    element.click();
  });
  await expect(page.locator(".saved")).toBeVisible();
  expect(await today(page)).toMatchObject({ owed: "₹7,900", received: "₹200" });
});

test("when the answer to Confirm is lost, confirming again does not pay twice", async ({ page }) => {
  await say(page, "Meena paid 200");
  await page.route("**/confirm", async (route) => {
    await route.fetch();
    await route.abort();
  }, { times: 1 });
  await button(page, "Confirm").click();
  await expect(confirmCard(page).locator(".notice")).toContainText("could not check if this was saved");
  await button(page, "Confirm").click();
  await expect(page.locator(".saved")).toContainText("already saved");
  expect(await today(page)).toMatchObject({ owed: "₹7,900", received: "₹200" });
});

test("Correct kills the first card, and the new one needs its own Confirm", async ({ page }) => {
  await say(page, "Meena paid 500");
  const firstConfirm = page.waitForRequest("**/correct");
  await button(page, "Correct").click();
  const oldTurn = (await firstConfirm).url().replace(/correct$/, "confirm");
  await expect(page.locator("#typed")).toHaveValue("Meena paid 500");
  await say(page, "Meena paid 50");
  await expect(confirmCard(page).locator(".amount")).toHaveText("₹50");
  const reply = await page.evaluate(
    async (url) =>
      (
        await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ expected: { balanceBeforePaise: 50_000, advanceBeforePaise: 0 } }),
        })
      ).json(),
    oldTurn,
  );
  expect(reply).toEqual({ result: "not_pending" });
  await button(page, "Confirm").click();
  await expect(page.locator(".saved")).toContainText("₹450");
  expect(await today(page)).toMatchObject({ owed: "₹8,050", received: "₹50" });
});

test("Cancel saves nothing", async ({ page }) => {
  await say(page, "Meena paid 200");
  await button(page, "Cancel").click();
  await expect(page.getByText("Cancelled. Nothing was saved.")).toBeVisible();
  expect(await today(page)).toMatchObject(START);
});

test("numbers sent by the browser with Confirm are ignored", async ({ page }) => {
  await say(page, "Meena paid 200");
  await page.route("**/confirm", (route) => {
    const original = JSON.parse(route.request().postData() ?? "{}");
    return route.continue({ postData: JSON.stringify({ ...original, amountPaise: 1, orderId: "x", customerId: "x" }) });
  });
  await button(page, "Confirm").click();
  await expect(page.locator(".saved .amount")).toHaveText("₹200");
});

test("anything unclear gets one question and saves nothing", async ({ page }) => {
  for (const [text, question] of [
    // First, because after a question about Lakshmi "she" would be Lakshmi.
    ["She paid 500", "Who paid?"],
    ["Lakshmi paid 500", "Which Lakshmi? Lakshmi, Gandhi Nagar / Lakshmi, Jayanagar"],
    ["Fatima paid 500", "Which order of Fatima? Blouse / Lehenga"],
    ["Meena paid for blouse", "How much did Meena pay?"],
    ["Meena paid 501", "Meena owes only ₹500. How much was paid?"],
    ["What is the weather", "Sorry, I can only note customers, orders, money and business expenses."],
  ] as const) {
    await say(page, text);
    await expect(page.locator(".ask")).toHaveText(question);
    await expect(confirmCard(page)).toHaveCount(0);
    await expect(page.locator("#typed")).toHaveValue(text);
  }
  await say(page, "Jayanagar Lakshmi paid 500");
  await expect(confirmCard(page)).toContainText("Churidar");
  expect(await today(page)).toMatchObject(START);
});

test("when the AI fails, nothing is saved and her words are kept", async ({ page }) => {
  for (const [ai, message] of [["down", "could not understand"], ["bad", "could not understand"], ["busy", "reached its limit"]] as const) {
    await control(page, { ai });
    await say(page, "Meena paid 200");
    await expect(page.locator(".notice")).toContainText(message);
    await expect(page.locator(".notice")).toContainText("Nothing was saved.");
    await expect(page.locator("#typed")).toHaveValue("Meena paid 200");
  }
  expect(await today(page)).toMatchObject(START);
});

test("phone numbers never reach the AI", async ({ page }) => {
  await say(page, "Meena 98765 43210 meena@okbank paid 200");
  // Nobody has that name, so it is shown as a new customer and not saved.
  await expect(page.locator(".review .badge")).toHaveText("New");
  const { aiCalls } = await control(page);
  expect(aiCalls).toHaveLength(1);
  expect(aiCalls[0]!.key).toBe("secret-gemini-key");
  expect(aiCalls[0]!.request.contents[0]!.parts[0]!.text).toBe("Meena [removed] [removed] paid 200");
});

test("signed-out requests are refused everywhere", async ({ playwright }) => {
  const stranger = await playwright.request.newContext({ baseURL: APP });
  const id = "33333333-3333-4333-8333-333333333333";
  for (const url of ["/api/turns", `/api/turns/${id}/confirm`, `/api/turns/${id}/correct`, `/api/turns/${id}/cancel`, "/api/conversation/cancel", "/api/demo/reset"]) {
    expect((await stranger.post(url, { data: {} })).status()).toBe(401);
  }
  expect((await stranger.get("/today")).url()).toContain("/sign-in");
  await stranger.dispose();
});

test("emptying a demo account asks first, says when it failed, and leaves nothing behind", async ({ page }) => {
  await page.goto("/settings");
  await page.route("**/api/demo/reset", (route) => route.abort(), { times: 1 });
  await button(page, "Empty this demo account").click();
  await button(page, "Yes, delete everything").click();
  await expect(page.locator(".notice")).toHaveText("This could not be saved. Please try again.");
  expect(await today(page)).toMatchObject(START);
  await page.goto("/settings");
  await button(page, "Empty this demo account").click();
  await button(page, "Yes, delete everything").click();
  await expect(page.getByRole("status")).toHaveText("The account is empty now.");
  // An emptied account is a new one again: nothing is left, and setup comes first.
  await page.goto("/today");
  await expect(page).toHaveURL(/\/onboarding$/);
  const [left] = await sql<{ n: number }>("select (select count(*) from public.turns) + (select count(*) from public.customers) + (select count(*) from public.payments) as n");
  expect(Number(left!.n)).toBe(0);
});

test("the screens fit a small phone in all three languages", async ({ page }) => {
  for (const name of ["ಕನ್ನಡ", "हिन्दी", "English"]) {
    await page.goto("/");
    await button(page, name).click();
    const width = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(await width()).toBeLessThanOrEqual(0);
    await page.locator("main > .stack > .pair button").first().click();
    await page.locator("#typed").fill("Fatima paid 1000 for lehenga");
    await page.locator("form button").click();
    await expect(confirmCard(page)).toBeVisible();
    expect(await width()).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/card-${name}.png` });
    await page.goto("/today");
    await expect(page.locator(".owed li").first()).toBeVisible();
    expect(await width()).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/today-${name}.png` });
  }
});
