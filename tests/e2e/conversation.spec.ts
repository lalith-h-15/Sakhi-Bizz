import { expect, test, type Page } from "@playwright/test";

// Conversations and advances in a browser, with a real PostgreSQL server behind it.
// Sarvam, Gemini and Supabase sign-in are stand-ins.

const FAKE = "http://localhost:4010";
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const confirmCard = (page: Page) => page.locator(".confirm");
const facts = (page: Page) => confirmCard(page).locator("dd");

async function control(page: Page, options: Record<string, string> = {}): Promise<{ aiCalls: { request: { systemInstruction: { parts: { text: string }[] }; contents: { parts: { text: string }[] }[] } }[] }> {
  return (await page.request.get(`${FAKE}/control?${new URLSearchParams({ mode: "ok", ...options })}`)).json();
}
async function type(page: Page, text: string) {
  if (!(await page.locator("#typed").isVisible())) await button(page, "Type instead").click();
  await page.locator("#typed").fill(text);
  await button(page, "Use this text").click();
}
async function speak(page: Page, text: string) {
  await control(page, { transcript: text });
  await page.locator(".mic").click();
  await expect(page.locator('.mic[data-phase="listening"]')).toBeVisible();
  await page.waitForTimeout(900);
  await page.locator(".mic").click();
  await expect(page.locator(".transcript")).toHaveText(text);
}
async function save(page: Page) {
  await button(page, "Confirm").click();
  await expect(page.locator(".saved")).toBeVisible();
}
async function today(page: Page) {
  await page.goto("/today");
  const [owed, received] = await page.locator(".amount").allTextContents();
  return { owed, received, advances: await page.locator(".advances li").allInnerTexts() };
}

test.beforeEach(async ({ page }) => {
  await control(page);
  await page.addInitScript(() => localStorage.getItem("sakhibiz-language") ?? localStorage.setItem("sakhibiz-language", "en"));
  await page.goto("/");
  await page.getByLabel("Demo password").fill("demo-pass");
  await button(page, "Open").click();
  await expect(page.locator(".mic")).toBeVisible();
  expect((await page.request.post("/api/demo/reset")).ok()).toBe(true);
  await page.goto("/");
});

test("spoken: which Lakshmi, tap, the other one, another amount, confirm", async ({ page }) => {
  await speak(page, "Lakshmi paid 500");
  await expect(page.locator(".ask")).toContainText("Which Lakshmi?");
  await page.screenshot({ path: "test-results/which.png", fullPage: true });
  await control(page);
  await button(page, "Lakshmi, Gandhi Nagar").click();
  await expect(facts(page)).toHaveText(["Silk blouse", "₹1,200", "₹700"]);
  // A tap needs no AI.
  expect((await control(page)).aiCalls).toEqual([]);

  await speak(page, "No, the other Lakshmi");
  await expect(facts(page)).toHaveText(["Churidar", "₹1,000", "₹500"]);
  const { aiCalls } = await control(page);
  expect(aiCalls).toHaveLength(1);
  expect(aiCalls[0]!.request.systemInstruction.parts[0]!.text).toContain("may be correcting");
  // Nothing about the conversation itself goes along.
  expect(JSON.stringify(aiCalls[0]!.request)).not.toMatch(/Jayanagar|Gandhi Nagar|1,?000|Silk/);

  await speak(page, "make it 300");
  await expect(confirmCard(page).locator(".amount")).toHaveText("₹300");
  await save(page);
  expect(await today(page)).toMatchObject({ owed: "₹7,800", received: "₹300" });
});

test("name, order and amount in three messages, two of them without the AI", async ({ page }) => {
  await type(page, "Fatima paid");
  await expect(page.locator(".ask")).toContainText("Which order of Fatima?");
  await control(page);
  await expect(button(page, "Blouse, owes ₹900")).toBeVisible();
  await type(page, "blouse");
  await expect(page.locator(".ask")).toHaveText("How much did Fatima pay?");
  await type(page, "1,200");
  await expect(page.locator(".ask")).toHaveText("Fatima owes only ₹900. How much was paid?");
  await type(page, "900");
  await expect(facts(page)).toHaveText(["Blouse", "₹900", "₹0"]);
  expect((await control(page)).aiCalls).toEqual([]);
});

test("a reload brings back the question, and later the card", async ({ page }) => {
  await type(page, "Lakshmi paid 500");
  await expect(page.locator(".ask")).toBeVisible();
  await page.reload();
  await expect(page.locator(".ask")).toContainText("Which Lakshmi?");
  await button(page, "Lakshmi, Jayanagar").click();
  await expect(confirmCard(page)).toBeVisible();
  await page.goto("/today");
  await page.goto("/");
  await expect(facts(page)).toHaveText(["Churidar", "₹1,000", "₹500"]);
  await save(page);
  await page.goto("/");
  await expect(page.locator(".mic")).toBeVisible();
  await expect(confirmCard(page)).toHaveCount(0);
});

test("an error or an unrelated sentence does not lose what was waiting", async ({ page }) => {
  await type(page, "Lakshmi paid 500");
  await expect(page.locator(".ask")).toContainText("Which Lakshmi?");
  await control(page, { ai: "down" });
  await type(page, "the one near the temple");
  await expect(page.locator(".notice")).toContainText("could not understand");
  await control(page);
  await type(page, "what is the weather");
  await expect(page.locator(".ask")).toContainText("only note payments");
  await expect(page.getByText("Still waiting for your answer:")).toBeVisible();
  await button(page, "Lakshmi, Jayanagar").click();
  await expect(confirmCard(page)).toBeVisible();
  await type(page, "yes");
  await expect(page.locator(".ask")).toContainText("Saying yes does not save it");
  await expect(confirmCard(page)).toBeVisible();
  expect(await today(page)).toMatchObject({ owed: "₹8,100", received: "₹0" });
});

test("a new subject says that the earlier entry was dropped", async ({ page }) => {
  await type(page, "Lakshmi paid 500");
  await expect(page.locator(".ask")).toBeVisible();
  await type(page, "Meena paid 200");
  await expect(facts(page)).toHaveText(["Blouse", "₹500", "₹300"]);
  await expect(page.getByText("The earlier one was dropped.")).toBeVisible();
});

test("an old choice on a second screen changes nothing and shows the latest", async ({ page, context }) => {
  await type(page, "Lakshmi paid 500");
  await expect(page.locator(".ask")).toBeVisible();
  const other = await context.newPage();
  await other.goto("/");
  await button(other, "Lakshmi, Jayanagar").click();
  await expect(confirmCard(other)).toBeVisible();
  await button(page, "Lakshmi, Gandhi Nagar").click();
  await expect(page.locator(".notice")).toContainText("Here is the latest");
  await expect(facts(page)).toHaveText(["Churidar", "₹1,000", "₹500"]);
});

test("cancelling a question ends it, also after a reload", async ({ page }) => {
  await type(page, "Lakshmi paid 500");
  await expect(page.locator(".ask")).toBeVisible();
  await button(page, "Cancel").click();
  await expect(page.getByText("Cancelled. Nothing was saved.")).toBeVisible();
  await page.reload();
  await expect(page.locator(".mic")).toBeVisible();
  await expect(page.locator(".ask")).toHaveCount(0);
});

test("an advance: saved, shown apart, then used in two parts", async ({ page }) => {
  await type(page, "Meena paid 1000 advance");
  await expect(facts(page)).toHaveText(["Advance", "₹0", "₹1,000"]);
  await page.screenshot({ path: "test-results/advance.png", fullPage: true });
  await save(page);
  await expect(page.locator(".saved")).toContainText("Unused advance: ₹1,000");
  // Received, but not taken off what she owes.
  const after = await today(page);
  expect(after).toMatchObject({ owed: "₹8,100", received: "₹1,000" });
  expect(after.advances.join()).toMatch(/Meena\s+₹1,000/);
  await page.screenshot({ path: "test-results/today-advance.png", fullPage: true });

  await page.goto("/");
  await type(page, "Use Meena's advance for blouse");
  await expect(confirmCard(page)).toContainText("Use the advance");
  await expect(facts(page)).toHaveText(["Blouse", "₹500", "₹0", "₹1,000", "₹500"]);
  await page.screenshot({ path: "test-results/use-advance.png", fullPage: true });
  await type(page, "300");
  await expect(facts(page)).toHaveText(["Blouse", "₹500", "₹200", "₹1,000", "₹700"]);
  await button(page, "Confirm").evaluate((element: HTMLButtonElement) => {
    element.click();
    element.click();
  });
  await expect(page.locator(".saved")).toContainText("Still owes ₹200");
  expect(await today(page)).toMatchObject({ owed: "₹7,800", received: "₹1,000" });

  // Using more than is left to pay is refused, with the amount that fits as a choice.
  await page.goto("/");
  await type(page, "Use Meena's advance for blouse");
  await type(page, "600");
  await expect(page.locator(".ask")).toContainText("Only ₹200 of Meena's advance can be used");
  await button(page, "Use ₹200").click();
  await save(page);
  await expect(page.locator(".saved")).toContainText("Fully paid");
  expect((await today(page)).received).toBe("₹1,000");
});

test("more than is owed is kept as an advance only when she says so", async ({ page }) => {
  await type(page, "Meena paid 700");
  await expect(page.locator(".ask")).toHaveText("Meena owes only ₹500. How much was paid?");
  await button(page, "₹500 for Blouse, ₹200 as advance").click();
  await expect(facts(page)).toHaveText(["Blouse", "₹500", "₹200", "₹500", "₹0", "₹0", "₹200"]);
  await save(page);
  expect(await today(page)).toMatchObject({ owed: "₹7,600", received: "₹700" });
});

test("a normal payment mentions an advance and leaves it alone", async ({ page }) => {
  await type(page, "Meena paid 100 advance");
  await save(page);
  await type(page, "Meena paid 200");
  await expect(confirmCard(page)).toContainText("There is an unused advance of ₹100. This payment does not use it.");
  await save(page);
  expect((await today(page)).advances.join()).toContain("₹100");
});

test("when the answer to Confirm is lost for an advance, it is still used once", async ({ page }) => {
  await type(page, "Meena paid 400 advance");
  await save(page);
  await type(page, "Use Meena's advance");
  await page.route("**/confirm", async (route) => {
    await route.fetch();
    await route.abort();
  }, { times: 1 });
  await button(page, "Confirm").click();
  await expect(confirmCard(page).locator(".notice")).toContainText("could not check if this was saved");
  await button(page, "Confirm").click();
  await expect(page.locator(".saved")).toContainText("already saved");
  expect(await today(page)).toMatchObject({ owed: "₹7,700", received: "₹400", advances: [] });
});

test("questions, choices and advance cards fit a small phone in all three languages", async ({ page }) => {
  for (const name of ["ಕನ್ನಡ", "हिन्दी", "English"]) {
    expect((await page.request.post("/api/demo/reset")).ok()).toBe(true);
    await page.goto("/");
    await button(page, name).click();
    const fits = async (shot: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/${shot}-${name}.png`, fullPage: true });
    };
    const send = async (text: string) => {
      if (!(await page.locator("#typed").isVisible())) await page.locator("main > button").click();
      await page.locator("#typed").fill(text);
      await page.locator("form button").click();
    };
    await send("Meena paid 700");
    await expect(page.locator(".choice")).toBeVisible();
    await fits("question");
    await page.locator(".choice").click();
    await expect(confirmCard(page)).toBeVisible();
    await fits("split");
    await page.locator(".confirm .big").click();
    await expect(page.locator(".saved")).toBeVisible();
    await page.goto("/today");
    await expect(page.locator(".advances li")).toBeVisible();
    await fits("advances");
  }
});
