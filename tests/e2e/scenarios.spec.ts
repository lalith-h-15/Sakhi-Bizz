import { expect, test, type Page } from "@playwright/test";
import { addCustomer, demoUser, ledger, sql } from "./database";
import { begin, button, control, evidence, save, seed, speak } from "./helpers";

// Scenarios A to L of phase 6.3, each checked in the browser and in the database rows.
// The app, the database rules and the browser are real. Sarvam and Gemini are stand-ins, and so is
// Supabase sign-in unless E2E_SUPABASE_URL is set. These are not real-service results.

const card = (page: Page) => page.locator(".confirm");
const facts = (page: Page) => card(page).locator("dd");
const SNAPSHOT = { expected: { balanceBeforePaise: 60_000, advanceBeforePaise: 0 } };

let user: string;
let meera: { customer: string; order: string };
let start: Awaited<ReturnType<typeof ledger>>;
const now = () => ledger(user, meera.order);

test.beforeEach(async ({ page }) => {
  await begin(page);
  user = await demoUser();
  meera = await addCustomer(user, "Meera", null, "Kurti", 60_000);
  start = await now();
  expect(start.balance).toBe(60_000);
});
const owedAfter = async (page: Page) => {
  await page.goto("/today");
  return (await page.locator(".owed:not(.advances, .entries) li").allInnerTexts()).map((row) => row.replace(/\s+/g, " "));
};

test("A. the exact amount", async ({ page }) => {
  await speak(page, "Meera paid 600 for kurti");
  await expect(page.locator(".transcript")).toHaveText("Meera paid 600 for kurti");
  await expect(facts(page)).toHaveText(["Kurti", "₹600", "₹0"]);
  await evidence(page, "A-1-card", { beforeConfirm: await now() });
  expect(await now()).toEqual(start);
  await save(page);
  const after = await now();
  expect(after).toEqual({ ...start, payments: start.payments + 1, allocations: start.allocations + 1, balance: 0 });
  const rows = await sql("select p.amount_paise as paid, a.amount_paise as allocated, a.order_id = $2 as right_order from public.payments p join public.payment_allocations a on a.payment_id = p.id where p.user_id = $1 and p.customer_id = $3", [user, meera.order, meera.customer]);
  expect(rows).toEqual([{ paid: 60_000, allocated: 60_000, right_order: true }]);
  expect((await owedAfter(page)).join()).not.toContain("Meera");
  await evidence(page, "A-2-today", { afterConfirm: after, rows });
});

test("B. a part of the amount", async ({ page }) => {
  await speak(page, "Meera paid 250 for kurti");
  await expect(facts(page)).toHaveText(["Kurti", "₹600", "₹350"]);
  await save(page);
  expect(await now()).toMatchObject({ payments: start.payments + 1, balance: 35_000 });
  expect(await owedAfter(page)).toContain("Meera Kurti ₹350 of ₹600");
  await evidence(page, "B-today", await now());
});

test("C. two customers with the same name", async ({ page }) => {
  const other = await addCustomer(user, "Meera", "Hebbal", "Kurti", 60_000);
  await speak(page, "Meera paid 100");
  await expect(page.locator(".ask")).toContainText("Which Meera?");
  await expect(card(page)).toHaveCount(0);
  expect(await now()).toEqual(start);
  await evidence(page, "C-question", await now());
  await button(page, /Hebbal/).click();
  await expect(card(page)).toContainText("Hebbal");
  expect(await now()).toEqual(start);
  await save(page);
  expect((await ledger(user, other.order)).balance).toBe(50_000);
  expect((await now()).balance).toBe(60_000);
});

test("D. an unclear amount", async ({ page }) => {
  await speak(page, "Meera paid for kurti");
  await expect(page.locator(".ask")).toContainText("How much did Meera pay?");
  await expect(card(page)).toHaveCount(0);
  expect(await now()).toEqual(start);
  await evidence(page, "D-question", await now());
});

test("E. she cancels", async ({ page }) => {
  await speak(page, "Meera paid 600 for kurti");
  await button(page, "Cancel").click();
  await expect(page.getByText("Cancelled.")).toContainText("Nothing was saved.");
  expect(await now()).toEqual(start);
  await evidence(page, "E-cancelled", await now());
});

test("F. Confirm arrives many times", async ({ page }) => {
  await speak(page, "Meera paid 600 for kurti");
  const sent = page.waitForRequest("**/confirm");
  await button(page, "Confirm").dblclick();
  const url = (await sent).url();
  const replies = await Promise.all(Array.from({ length: 10 }, async () => (await (await page.request.post(url, { data: SNAPSHOT })).json()).result));
  expect(new Set(replies)).toEqual(new Set(["already_confirmed"]));
  expect(await now()).toMatchObject({ payments: start.payments + 1, balance: 0 });
  await evidence(page, "F-saved-once", { replies, after: await now() });
});

for (const ai of ["down", "busy", "bad", "empty", "garbage", "cut"]) {
  test(`G. Gemini fails (${ai})`, async ({ page }) => {
    await speak(page, "Meera paid 600 for kurti", { ai });
    await expect(page.locator(".notice")).toContainText("Nothing was saved.");
    await expect(card(page)).toHaveCount(0);
    expect(await now()).toEqual(start);
    await expect(page.locator("#typed")).toHaveValue("Meera paid 600 for kurti");
    if (ai === "down") await evidence(page, "G-gemini-down", await now());
  });
}

test("H. Sarvam fails, and she types instead", async ({ page }) => {
  await speak(page, "Meera paid 600 for kurti", { mode: "down" });
  await expect(page.locator(".notice")).toContainText("Nothing was saved.");
  expect(await now()).toEqual(start);
  await evidence(page, "H-sarvam-down", await now());
  await control(page);
  await page.locator("#typed").fill("Meera paid 600 for kurti");
  await button(page, "Use this text").click();
  await save(page);
  expect((await now()).balance).toBe(0);
});

test("I. the balance changes while the card is open", async ({ page }) => {
  await speak(page, "Meera paid 200 for kurti");
  await expect(facts(page)).toHaveText(["Kurti", "₹600", "₹400"]);
  // The order becomes smaller in the meantime.
  await sql("update public.orders set total_paise = 50000 where id = $1", [meera.order]);
  await button(page, "Confirm").click();
  await expect(facts(page)).toHaveText(["Kurti", "₹500", "₹300"]);
  await expect(card(page).locator(".notice")).toContainText("Here is the latest");
  expect(await now()).toMatchObject({ payments: start.payments, balance: 50_000 });
  await evidence(page, "I-refreshed", await now());
  await save(page);
  expect(await now()).toMatchObject({ payments: start.payments + 1, balance: 30_000 });
});

test("J. two payments for one order at the same moment", async ({ page }) => {
  // Two waiting cards for the full amount, as an older version of the app could leave behind.
  const cards = await sql<{ id: string }>(
    `insert into public.turns (user_id, input_kind, language, input_text, status, customer_id, order_id, amount_paise, order_paise)
     select $1, 'typed', 'en', 'x', 'pending_confirmation', $2, $3, 60000, 60000 from generate_series(1, 6) returning id`,
    [user, meera.customer, meera.order],
  );
  const replies = await Promise.all(cards.map(async ({ id }) => (await (await page.request.post(`/api/turns/${id}/confirm`, { data: SNAPSHOT })).json()).result));
  expect(replies.filter((r) => r === "confirmed")).toHaveLength(1);
  expect(replies.filter((r) => r === "over_balance")).toHaveLength(5);
  expect(await now()).toMatchObject({ payments: start.payments + 1, allocations: start.allocations + 1, balance: 0 });
  await evidence(page, "J-one-winner", { replies, after: await now() });
});

test("K. another user's card and entries", async ({ page }) => {
  await seed("22222222-2222-4222-8222-222222222222");
  const [stranger] = await sql<{ user_id: string }>("select user_id from public.customers where user_id <> $1 limit 1", [user]);
  expect(stranger).toBeDefined();
  const theirs = await addCustomer(stranger!.user_id, "Stranger", null, "Saree", 90_000);
  const [turn] = await sql<{ id: string }>(
    `insert into public.turns (user_id, input_kind, language, input_text, status, customer_id, order_id, amount_paise, order_paise)
     values ($1, 'typed', 'en', 'x', 'pending_confirmation', $2, $3, 90000, 90000) returning id`,
    [stranger!.user_id, theirs.customer, theirs.order],
  );
  const before = await ledger(stranger!.user_id, theirs.order);
  const statuses: Record<string, number> = {};
  for (const action of ["confirm", "correct", "cancel", "reverse"]) {
    statuses[action] = (await page.request.post(`/api/turns/${turn!.id}/${action}`, { data: { ...SNAPSHOT, reason: "mistake" } })).status();
  }
  expect(statuses).toEqual({ confirm: 404, correct: 404, cancel: 404, reverse: 404 });
  expect(await ledger(stranger!.user_id, theirs.order)).toEqual(before);
  expect((await sql("select status from public.turns where id = $1", [turn!.id]))[0]).toEqual({ status: "pending_confirmation" });
  await page.goto("/today");
  await expect(page.locator("main")).not.toContainText("Stranger");
  await speak(await home(page), "Stranger paid 900");
  // To her this is a new name. Nothing shows that another account has it.
  await expect(page.locator(".review .badge")).toHaveText("New");
  await expect(page.locator(".review .event")).toContainText("Stranger");
  await evidence(page, "K-unknown", { statuses, theirs: before });
  await sql("delete from public.turns where id = $1", [turn!.id]);
  await sql("delete from public.orders where id = $1", [theirs.order]);
  await sql("delete from public.customers where id = $1", [theirs.customer]);
});
async function home(page: Page) {
  await page.goto("/");
  return page;
}

test("L. the network fails while the words are being understood", async ({ page, context }) => {
  await page.route("**/api/turns", (route) => route.abort("internetdisconnected"));
  await speak(page, "Meera paid 600 for kurti");
  await expect(page.locator(".notice")).toContainText("I could not connect");
  await expect(card(page)).toHaveCount(0);
  await page.unroute("**/api/turns");
  await context.setOffline(false);
  await button(page, "Use this text").click();
  await expect(card(page)).toBeVisible();
  expect(await now()).toEqual(start);
});

test("L. the network fails before Confirm arrives", async ({ page }) => {
  await speak(page, "Meera paid 600 for kurti");
  await page.route("**/confirm", (route) => route.abort("connectionreset"));
  await button(page, "Confirm").click();
  await expect(card(page).locator(".notice")).toContainText("I could not check if this was saved");
  await expect(page.locator(".saved")).toHaveCount(0);
  expect(await now()).toEqual(start);
  await evidence(page, "L-confirm-lost", await now());
  await page.unroute("**/confirm");
  await save(page);
  expect(await now()).toMatchObject({ payments: start.payments + 1, balance: 0 });
});

test("L. the network fails after Confirm was carried out", async ({ page }) => {
  await speak(page, "Meera paid 600 for kurti");
  await page.route("**/confirm", async (route) => {
    await route.fetch();
    await route.abort("connectionreset");
  });
  await button(page, "Confirm").click();
  await expect(card(page).locator(".notice")).toContainText("It will not be saved twice");
  expect(await now()).toMatchObject({ payments: start.payments + 1, balance: 0 });
  await page.unroute("**/confirm");
  await save(page);
  await expect(page.locator(".saved")).toContainText("already saved");
  expect(await now()).toMatchObject({ payments: start.payments + 1, balance: 0 });
  await evidence(page, "L-answer-lost", await now());
});
