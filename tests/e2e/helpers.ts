import { mkdirSync, writeFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { sql } from "./database";
import { FAKE } from "./ports.mjs";

export { FAKE };
export const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });

export async function control(page: Page, options: Record<string, string> = {}): Promise<{ calls: unknown[]; aiCalls: unknown[] }> {
  return (await page.request.get(`${FAKE}/control?${new URLSearchParams({ mode: "ok", ...options })}`)).json();
}

const USER = "11111111-1111-4111-8111-111111111111";
/** Test records only exist in the throwaway test database. The app itself cannot make them. */
export async function seed(user = USER) {
  await sql(`select set_config('request.jwt.claims', '{"sub":"${user}","role":"authenticated"}', false), public.seed_test_data()`);
}
/** An account without a single record, like that of a new user. */
export async function clear(user = USER) {
  await sql(`select set_config('request.jwt.claims', '{"sub":"${user}","role":"authenticated"}', false), public.reset_demo()`);
}

export async function signIn(page: Page, password = "demo-pass") {
  await page.addInitScript(() => localStorage.getItem("sakhibiz-language") ?? localStorage.setItem("sakhibiz-language", "en"));
  await page.goto("/");
  await page.getByLabel("Password").fill(password);
  await button(page, "Sign in").click();
}
/** Signs in with fresh test records, in English. */
export async function begin(page: Page) {
  await control(page);
  await seed();
  await signIn(page);
  await expect(page.locator(".mic")).toBeVisible();
}

/** The browser records from a fake microphone, and the stand-in for Sarvam "hears" this text. */
export async function speak(page: Page, text: string, options: Record<string, string> = {}) {
  await control(page, { transcript: text, ...options });
  await page.locator(".mic").click();
  await expect(page.locator('.mic[data-phase="listening"]')).toBeVisible();
  await page.waitForTimeout(800);
  await page.locator(".mic").click();
}
export async function write(page: Page, text: string) {
  if (!(await page.locator("#typed").isVisible())) await button(page, "Type instead").click();
  await page.locator("#typed").fill(text);
  await button(page, "Use this text").click();
}
export async function save(page: Page) {
  await button(page, "Confirm").click();
  await expect(page.locator(".saved")).toBeVisible();
}

/** Keeps a screenshot and the database rows of a test when E2E_EVIDENCE names a folder. */
export async function evidence(page: Page, name: string, rows?: unknown) {
  const folder = process.env.E2E_EVIDENCE;
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  await page.screenshot({ path: `${folder}/${name}.png`, fullPage: true, style: ".top, .tabs, .save-bar { position: static !important }" });
  if (rows !== undefined) writeFileSync(`${folder}/${name}.json`, `${JSON.stringify(rows, null, 2)}\n`);
}

/** Goes through the first setup in whatever language is chosen, with one item on the price list. */
export async function onboard(page: Page, more: { name?: string; owner?: string; type?: string; practice?: boolean; item?: string; price?: string; way?: string } = {}) {
  await page.locator(".welcome .primary").click();
  await page.locator("#ob-business").fill(more.name ?? "Saroja Tailors");
  await page.locator("#ob-owner").fill(more.owner ?? "Saroja");
  await page.locator("#ob-type").selectOption(more.type ?? "tailoring");
  await page.locator('.setup form input[type="checkbox"]').first().check();
  // A demo account is a practice account already, and is not asked.
  const practice = page.locator('.setup form input[type="checkbox"]').nth(1);
  if (more.practice && (await practice.count())) await practice.check();
  if (more.way) await page.locator(".setup .ways button", { hasText: more.way }).click();
  await page.locator(".setup form button.primary").click();
  await expect(page.locator(".chips button").first()).toBeVisible();
  await page.locator(".setup .stack > button:not(.primary):not(.quiet)").click();
  const row = page.getByTestId("ob-item");
  await row.locator('input:not([inputmode])').fill(more.item ?? "Saree fall");
  await row.locator('input[inputmode="decimal"]').fill(more.price ?? "90");
  await page.locator(".setup .stack > button.primary").click();
  await page.locator(".setup .stack > button.primary").click();
  await page.locator(".setup a.button:not(.primary)").click();
  await expect(page).toHaveURL(/\/today$/);
}
