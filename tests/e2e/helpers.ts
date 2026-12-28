import { mkdirSync, writeFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

export const FAKE = "http://localhost:4010";
export const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });

export async function control(page: Page, options: Record<string, string> = {}): Promise<{ calls: unknown[]; aiCalls: unknown[] }> {
  return (await page.request.get(`${FAKE}/control?${new URLSearchParams({ mode: "ok", ...options })}`)).json();
}

/** Signs in with fresh demo data, in English. */
export async function begin(page: Page) {
  await control(page);
  await page.addInitScript(() => localStorage.getItem("sakhibiz-language") ?? localStorage.setItem("sakhibiz-language", "en"));
  await page.goto("/");
  await page.getByLabel("Demo password").fill("demo-pass");
  await button(page, "Open").click();
  await expect(page.locator(".mic")).toBeVisible();
  expect((await page.request.post("/api/demo/reset")).ok()).toBe(true);
  await page.goto("/");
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
  await page.screenshot({ path: `${folder}/${name}.png`, fullPage: true });
  if (rows !== undefined) writeFileSync(`${folder}/${name}.json`, `${JSON.stringify(rows, null, 2)}\n`);
}
