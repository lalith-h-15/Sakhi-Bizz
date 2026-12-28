import { expect, test, type Page } from "@playwright/test";
import { demoUser, sql } from "./database";
import { begin, button, evidence, save, write } from "./helpers";

// Taking back something she confirmed, on Today.

const entries = (page: Page) => page.locator(".entries > li");
const totals = async (page: Page) => (await page.locator(".total .amount, .received .amount").allTextContents()).join(" ");
const open = async (page: Page, index = 0) => {
  await entries(page).nth(index).getByRole("button", { name: /^This is wrong/ }).click();
  await expect(page.locator(".take-back")).toBeVisible();
};
async function pay(page: Page, text: string) {
  await page.goto("/");
  await write(page, text);
  await save(page);
}

test.beforeEach(({ page }) => begin(page));

test("she takes back a wrong payment, says the right one, and both stay in the list", async ({ page }) => {
  await page.goto("/today");
  await expect(page.getByText("Nothing yet.")).toBeVisible();
  await pay(page, "Meena paid 300 for blouse");
  await page.getByRole("link", { name: "See Today" }).click();
  await expect(entries(page)).toHaveCount(1);
  expect(await totals(page)).toBe("₹7,800 ₹300");

  await open(page);
  await expect(page.locator(".take-back dd")).toHaveText(["₹200", "₹500"]);
  // Looking at it changes nothing, and it cannot be taken back without a reason.
  await expect(button(page, "Take it back")).toBeDisabled();
  await button(page, "Keep it").click();
  await expect(page.locator(".take-back")).toHaveCount(0);

  await open(page);
  await page.getByLabel("The amount").check();
  await evidence(page, "reversal-1-card");
  await button(page, "Take it back").click();
  await expect(page.getByRole("status")).toContainText("Taken back.");
  await expect(entries(page).first()).toContainText("Taken back: The amount");
  await expect(entries(page).getByRole("button")).toHaveCount(0);
  await expect.poll(() => totals(page)).toBe("₹8,100 ₹0");
  await evidence(page, "reversal-2-taken-back", await sql("select event, reason, amount_paise from public.ledger_events where user_id = $1 order by id", [await demoUser()]));

  await page.getByRole("link", { name: "Say the right one" }).click();
  await write(page, "Meena paid 200 for blouse");
  await save(page);
  await page.goto("/today");
  await expect(entries(page)).toHaveCount(2);
  expect(await totals(page)).toBe("₹7,900 ₹200");
});

test("two fast taps, and a lost answer, take it back once", async ({ page }) => {
  await pay(page, "Meena paid 300 for blouse");
  await page.goto("/today");
  await open(page);
  await page.getByLabel("I tapped by mistake").check();
  await page.route("**/reverse", async (route) => {
    await route.fetch();
    await route.abort("connectionreset");
  });
  await button(page, "Take it back").evaluate((e: HTMLButtonElement) => {
    e.click();
    e.click();
  });
  await expect(page.locator(".take-back .notice")).toContainText("It will not be done twice");
  await page.unroute("**/reverse");
  await button(page, "Take it back").click();
  await expect(page.getByRole("status")).toContainText("Taken back.");
  const user = await demoUser();
  expect(await sql("select count(*) as n from public.ledger_events where user_id = $1 and event = 'reversed'", [user])).toEqual([{ n: 1 }]);
  await expect.poll(() => totals(page)).toBe("₹8,100 ₹0");
});

test("figures that changed meanwhile are shown, and she decides again", async ({ page, context }) => {
  await pay(page, "Meena paid 100 for blouse");
  await page.goto("/today");
  await open(page);
  await expect(page.locator(".take-back dd")).toHaveText(["₹400", "₹500"]);
  await page.getByLabel("The amount").check();
  await pay(await context.newPage(), "Meena paid 50 for blouse");

  await button(page, "Take it back").click();
  await expect(page.locator(".take-back .notice")).toContainText("Here is the latest");
  await expect(page.locator(".take-back dd")).toHaveText(["₹350", "₹450"]);
  await button(page, "Take it back").click();
  await expect(page.getByRole("status")).toContainText("Taken back.");
  await expect.poll(() => totals(page)).toBe("₹8,050 ₹50");
});

test("a used advance has to be freed first", async ({ page }) => {
  await pay(page, "Meena paid 400 advance");
  await pay(page, "Use Meena's advance for blouse");
  await page.goto("/today");
  expect(await totals(page)).toBe("₹7,700 ₹400");
  await open(page, 1);
  await expect(page.locator(".take-back .notice")).toContainText("Take back that use first");
  await expect(button(page, "Take it back")).toHaveCount(0);

  for (const [index, after] of [[0, "₹8,100 ₹400"], [1, "₹8,100 ₹0"]] as const) {
    await open(page, index);
    await page.getByLabel("The order").check();
    await button(page, "Take it back").click();
    await expect.poll(() => totals(page)).toBe(after);
  }
  await expect(page.locator(".advances")).toHaveCount(0);
});

test("the server refuses a request without a reason or without the figures", async ({ page }) => {
  await pay(page, "Meena paid 300 for blouse");
  const user = await demoUser();
  const [turn] = await sql<{ turn_id: string }>("select turn_id from public.ledger_events where user_id = $1 and event = 'confirmed'", [user]);
  const url = `/api/turns/${turn!.turn_id}/reverse`;
  const expected = { balanceBeforePaise: 20_000, advanceBeforePaise: 0 };
  for (const data of [undefined, {}, { reason: "mistake" }, { expected }, { reason: "because", expected }, { reason: "mistake", expected: { ...expected, balanceBeforePaise: "20000" } }, "{", "x".repeat(2000)]) {
    expect((await page.request.post(url, { data, headers: { "content-type": "application/json" } })).status()).toBe(400);
  }
  expect((await page.request.post("/api/turns/not-an-id/reverse", { data: { reason: "mistake", expected } })).status()).toBe(404);
  // An amount in the request changes nothing.
  const reply = await page.request.post(url, { data: { reason: "mistake", expected, amountPaise: 1 } });
  expect(await reply.json()).toMatchObject({ result: "reversed", entry: { amountPaise: 30_000 } });
});

test("it fits a small phone in all three languages, and works with a keyboard", async ({ page }) => {
  await pay(page, "Meena paid 300 for blouse");
  for (const [language, name] of [["kn", "ಕನ್ನಡ"], ["hi", "हिन्दी"], ["en", "English"]] as const) {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/today");
    await button(page, name).click();
    await entries(page).first().getByRole("button").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".take-back")).toBeVisible();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    await expect(page.locator(".take-back input").first()).toBeChecked();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    const small = await page.locator(".entries button:visible, .take-back label:visible").evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().height < 48).map((e) => e.textContent));
    expect(small).toEqual([]);
    await evidence(page, `reversal-small-${language}`);
  }
});
