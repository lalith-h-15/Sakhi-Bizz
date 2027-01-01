// The public sample. Run on its own: E2E_PUBLIC=1 npx playwright test
import { expect, test } from "@playwright/test";
import { sql } from "./database";
import { button, control, evidence } from "./helpers";

const ALICE = "11111111-1111-4111-8111-111111111111";
const counts = async () => (await sql(`select (select count(*) from public.turns where user_id = $1) as turns, (select count(*) from public.customers where user_id = $1) as customers,
  (select count(*) from public.passports where user_id = $1) as passports, (select count(*) from public.catalogue_items where user_id = $1) as items,
  (select business_name from public.profiles where user_id = $1) as name`, [ALICE]))[0];

test.beforeAll(async () => {
  await sql(`select set_config('request.jwt.claims', '{"sub":"${ALICE}","role":"authenticated"}', false), public.reset_and_seed_demo()`);
});

test("opens on Meena's dashboard without a sign-in, shows every screen, and changes nothing", async ({ page, context }) => {
  await control(page);
  const before = await counts();
  await page.goto("/");
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole("heading", { name: /Meena Tailoring Studio/ })).toBeVisible();
  await expect(page.locator(".total .amount")).toHaveText("₹1,000");
  await expect(page.getByLabel("Password")).toHaveCount(0);
  await evidence(page, "public-today");
  expect((await context.cookies()).filter(({ name }) => name.startsWith("sb-"))).toEqual([]);

  for (const path of ["/customers", "/history", "/statements", "/more", "/products", "/reports", "/passport", "/settings", "/share", "/activity", "/?talk=1"]) {
    await page.goto(path);
    await expect(page.locator(".screen h1"), path).toBeVisible();
    await expect(page.locator(".practice").first(), path).toContainText("sample business");
    await expect(page.getByRole("alert").filter({ hasText: "Could not load" }), path).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
  }
  await page.goto("/reports");
  await expect(page.locator(".tiles")).toContainText("₹2,290");
  await page.goto("/passport");
  await expect(page.getByText("This passport was not issued")).toBeVisible();
  expect((await page.request.get("/api/reports/download?file=passport")).status()).toBe(200);

  // Nothing can be written, also not by calling the server directly.
  for (const [path, data] of [
    ["/api/profile", {}], ["/api/products", {}], ["/api/demo/reset", undefined], ["/api/demo/seed", undefined], ["/api/passports", {}],
    ["/api/batch", {}], ["/api/turns", {}], ["/api/transcribe", undefined], ["/api/bill", {}], ["/api/statements", {}],
  ] as const) {
    const reply = await page.request.post(path, { data, headers: { origin: new URL(page.url()).origin } });
    expect([401, 403], `${path} ${reply.status()}`).toContain(reply.status());
  }
  await page.goto("/products");
  await page.locator('[data-tour="add-product"]').click();
  await page.getByLabel("Name", { exact: true }).fill("Intruder");
  await page.getByLabel("Price in rupees").fill("1");
  await button(page, "Save").click();
  await expect(page.locator(".blocked")).toContainText("nothing was saved");
  expect(await counts()).toEqual(before);
  expect((await control(page)).aiCalls).toEqual([]);

  // The tour uses Meena's records.
  await page.goto("/today");
  await button(page, "Start the guided tour").click();
  await expect(page.locator(".tour")).toContainText("In Meena's sample");
  await evidence(page, "public-tour");
});

test("someone who signed in on this phone is asked to sign in again, not shown the sample", async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem("sakhibiz-language", "en"));
  await page.goto("/sign-in");
  await page.getByLabel("Password").fill("demo-pass");
  await button(page, "Sign in").click();
  await expect(page.locator(".mic")).toBeVisible();
  await context.clearCookies({ name: /^sb-/ });
  await page.goto("/today");
  await expect(page).toHaveURL(/sign-in/);
  await expect(page.getByRole("link", { name: "See the sample without signing in" })).toBeVisible();
});
