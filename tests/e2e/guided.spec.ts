// A new entrepreneur's first setup, coming back, editing, and the guided tour.
import { expect, test } from "@playwright/test";
import { sql } from "./database";
import { button, clear, control, evidence, seed, signIn } from "./helpers";

const ALICE = "11111111-1111-4111-8111-111111111111";
const profile = async () => (await sql<{ done: Date | null; name: string }>("select onboarding_completed_at as done, business_name as name from public.profiles where user_id = $1", [ALICE]))[0];

test.beforeEach(async ({ page }) => {
  await control(page);
  await clear();
  await signIn(page);
});

test("setup cannot be left half done, is finished once, and is not asked again", async ({ page }) => {
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.locator(".welcome .primary").click();
  await page.locator("#ob-business").fill("Saroja Foods");
  await page.locator("#ob-type").selectOption("food");
  await page.locator(".setup form button.primary").click();
  // Nothing on the list yet: she cannot go on.
  await page.locator(".setup .stack > button.primary").click();
  await expect(page.getByRole("alert").filter({ hasText: "Add at least one item" })).toBeVisible();
  expect((await profile())!.done).toBeNull();
  // Leaving now and coming back leads to setup again, also from the dashboard.
  await page.goto("/today");
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.locator(".welcome .primary").click();
  await expect(page.locator("#ob-business")).toHaveValue("Saroja Foods");
  await page.locator(".setup form button.primary").click();
  await page.getByRole("button", { name: /^\+ Homemade pickle/ }).click();
  await button(page, "Add a product or service").click();
  await page.getByTestId("ob-item").nth(1).locator("input:not([inputmode])").fill("Laddoo");
  await page.getByTestId("ob-item").nth(1).locator('input[inputmode="decimal"]').fill("300");
  await page.getByRole("button", { name: "Remove: Homemade pickle" }).click();
  await button(page, "Next").click();
  await expect(page.locator(".setup .owed li")).toHaveText([/Laddoo.*₹300/]);
  expect((await profile())!.done).toBeNull();
  await button(page, "Yes, this is right. Finish").click();
  await expect(page.getByRole("heading", { name: "Your business is ready!" })).toBeVisible();
  const first = (await profile())!.done!;
  expect(first).toBeTruthy();
  await page.getByRole("link", { name: "Go to dashboard" }).click();
  await expect(page).toHaveURL(/\/today$/);
  // No transaction was made, and she still is not sent back.
  for (const path of ["/", "/today", "/onboarding"]) {
    await page.goto(path);
    await expect(page).not.toHaveURL(/onboarding/);
  }
  // Editing the business keeps setup as done.
  await page.goto("/settings");
  await page.getByLabel(/^Name of your business/).fill("Saroja Kitchen");
  await button(page, "Save").click();
  await expect(page.getByRole("status")).toBeVisible();
  expect(await profile()).toEqual({ done: first, name: "Saroja Kitchen" });
});

test("the tour goes to real screens, is kept over a reload, and can be skipped, closed and started again", async ({ page }) => {
  // A business in use: invented records, so there is nothing to set up.
  await seed();
  await page.goto("/more");
  await button(page, "Start the guided tour").click();
  const tour = page.locator(".tour");
  await expect(tour).toContainText("Step 1 of 10");
  await tour.getByRole("link", { name: "Take me to this screen" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.locator('[data-tour="profile"]')).toHaveClass(/tour-mark/);
  await tour.getByRole("button", { name: "Next" }).click();
  await tour.getByRole("link", { name: "Take me to this screen" }).click();
  await expect(page.locator('[data-tour="add-product"]')).toHaveClass(/tour-mark/);
  await tour.getByRole("button", { name: "Skip this step" }).click();
  await page.reload();
  await expect(tour).toContainText("Step 3 of 10");
  await tour.getByRole("button", { name: "Back" }).click();
  await expect(tour).toContainText("Step 2 of 10");
  await tour.getByRole("button", { name: "Close the tour" }).click();
  await expect(tour).toHaveCount(0);
  await page.goto("/more");
  await button(page, "Continue from step 2").click();
  // Every step leads to a screen that has the control it names.
  await button(page, "Back").click();
  for (let n = 1; n <= 10; n++) {
    await expect(tour).toContainText(`Step ${n} of 10`);
    const go = tour.getByRole("link", { name: "Take me to this screen" });
    if (await go.isVisible()) await go.click();
    await expect(page.locator(".tour-mark").first(), `step ${n}`).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `step ${n}`).toBeLessThanOrEqual(0);
    await evidence(page, `tour-${n}`);
    await tour.getByRole("button", { name: n === 10 ? "Finish" : "Next", exact: true }).click();
  }
  await page.goto("/more");
  await expect(page.getByText("You have finished the tour.")).toBeVisible();
  await button(page, "Start the guided tour").click();
  await expect(tour).toContainText("Step 1 of 10");
  await button(page, "ಕನ್ನಡ").click();
  await expect(tour).toContainText("ಹಂತ 1 / 10");
});
