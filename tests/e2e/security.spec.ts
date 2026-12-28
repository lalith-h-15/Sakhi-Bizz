import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";
import { addCustomer, demoUser, ledger, sql } from "./database";
import { begin, button, control, save, speak, write } from "./helpers";
import { APP } from "./ports.mjs";

// Attempts to get past the app's protections. Harmless, and only against the test server.

test.beforeEach(({ page }) => begin(page));

test("text from speech, the AI and the records is shown as text, never run", async ({ page }) => {
  const attack = `<img src=x onerror="window.hacked=1">`;
  const user = await demoUser();
  await addCustomer(user, attack, attack, attack, 10_000);
  await speak(page, `${attack} paid 100`);
  await expect(page.locator(".transcript")).toContainText("<img");
  await expect(page.locator(".confirm .person")).toContainText("<img");
  await save(page);
  await page.goto("/today");
  await expect(page.locator(".entries")).toContainText("<img");
  expect(await page.evaluate(() => (window as unknown as { hacked?: number }).hacked)).toBeUndefined();
  expect(await page.locator("main img").count()).toBe(0);
});

test("SQL in her words is only text", async ({ page }) => {
  const user = await demoUser();
  const [before] = await sql("select count(*) as n from public.customers");
  await write(page, "Robert'); drop table public.payments; -- paid 100");
  await expect(page.locator(".ask")).toHaveCount(0);
  await expect(page.locator(".review .badge")).toHaveText("New");
  await expect(page.locator(".review .event")).toContainText("Robert'); drop table");
  await expect(page.locator(".confirm")).toHaveCount(0);
  expect(await sql("select count(*) as n from public.customers")).toEqual([before]);
  const [turn] = await sql("select items->0->>'said' as said from public.batches where user_id = $1 and status = 'open'", [user]);
  expect(turn).toEqual({ said: "Robert'); drop table public.payments; -- paid 100" });
});

test("another website cannot act for her", async ({ page }) => {
  await write(page, "Meena paid 300 for blouse");
  await expect(page.locator(".confirm")).toBeVisible();
  const user = await demoUser();
  const [turn] = await sql<{ id: string; order_id: string }>("select id, order_id from public.turns where user_id = $1 and status = 'pending_confirmation'", [user]);
  const before = await ledger(user, turn!.order_id);
  const app = APP;
  const targets = [`${app}/api/turns/${turn!.id}/confirm`, `${app}/api/demo/reset`, `${app}/api/conversation/cancel`];
  // 127.0.0.1 is another site than localhost, in the same browser that is signed in.
  const evil = createServer((_, res) => res.writeHead(200, { "content-type": "text/html" }).end("<h1>Another website</h1>")).listen(0);
  try {
    await page.goto(`http://127.0.0.1:${(evil.address() as AddressInfo).port}/`);
    await page.evaluate(async (urls) => {
      const body = JSON.stringify({ expected: { balanceBeforePaise: 50_000, advanceBeforePaise: 0 } });
      for (const url of urls) await fetch(url, { method: "POST", mode: "no-cors", credentials: "include", body }).catch(() => {});
    }, targets);
    // A real form post, which browsers allow between websites.
    const [reply] = await Promise.all([
      page.waitForResponse(`${app}/api/demo/reset`),
      page.evaluate((url) => {
        const form = document.body.appendChild(Object.assign(document.createElement("form"), { method: "post", action: url }));
        form.submit();
      }, `${app}/api/demo/reset`),
    ]);
    expect(reply.status()).toBe(401);
  } finally {
    evil.close();
  }
  expect(await ledger(user, turn!.order_id)).toEqual(before);
  expect(await sql("select status from public.turns where id = $1", [turn!.id])).toEqual([{ status: "pending_confirmation" }]);
});

test("without a session nothing answers, and the screen says so", async ({ page, context }) => {
  await write(page, "Meena paid 300 for blouse");
  await expect(page.locator(".confirm")).toBeVisible();
  await context.clearCookies();
  await button(page, "Confirm").click();
  await expect(page.locator(".notice")).toContainText("Please sign in again.");
  const id = "11111111-1111-4111-8111-111111111111";
  for (const path of ["transcribe", "turns", `turns/${id}/confirm`, `turns/${id}/correct`, `turns/${id}/cancel`, `turns/${id}/reverse`, "conversation/cancel", "demo/reset"]) {
    expect((await page.request.post(`/api/${path}`)).status(), path).toBe(401);
  }
  await page.goto("/today");
  await expect(page).toHaveURL(/sign-in/);
});

test("broken, oversized and invented requests are refused before any AI is called", async ({ page }) => {
  await control(page);
  const headers = { "content-type": "application/json" };
  const words = { text: "Meena paid 300", language: "en", kind: "typed" };
  for (const [data, status] of [
    ["{", 400],
    ["null", 400],
    [{ ...words, amountPaise: 1 }, 400],
    [{ ...words, language: "fr" }, 400],
    [{ ...words, text: "" }, 400],
    [{ ...words, text: "x".repeat(1_001) }, 400],
    [{ ...words, text: "x".repeat(9_000) }, 413],
    [{ choice: 0, step: { id: "x", version: 1 }, language: "en" }, 400],
  ] as const) {
    expect((await page.request.post("/api/turns", { data, headers })).status()).toBe(status);
  }
  expect((await control(page)).aiCalls).toHaveLength(0);
});

test("a card that was never made, or not confirmed, cannot become money", async ({ page }) => {
  const user = await demoUser();
  const [before] = await sql("select count(*) as n from public.payments where user_id = $1", [user]);
  const data = { expected: { balanceBeforePaise: 50_000, advanceBeforePaise: 0 }, reason: "mistake" };
  expect((await page.request.post("/api/turns/33333333-3333-4333-8333-333333333333/confirm", { data })).status()).toBe(404);
  // A question is not a card.
  await write(page, "Lakshmi paid 500");
  await expect(page.locator(".question")).toBeVisible();
  const [question] = await sql<{ id: string }>("select id from public.turns where user_id = $1 and status = 'needs_clarification'", [user]);
  expect(await (await page.request.post(`/api/turns/${question!.id}/confirm`, { data })).json()).toEqual({ result: "not_pending" });
  expect((await page.request.post(`/api/turns/${question!.id}/reverse`, { data })).status()).toBe(404);
  expect(await sql("select count(*) as n from public.payments where user_id = $1", [user])).toEqual([before]);
});
