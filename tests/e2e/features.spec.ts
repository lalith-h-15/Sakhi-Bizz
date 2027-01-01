// Scenarios A to H of the complete product, in a real browser at phone size, against the real database functions.
// Sarvam, Gemini and the sign-in service are stand-ins. Every record is invented.
import { readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { sql } from "./database";
import { button, clear, control, evidence, onboard, signIn, speak } from "./helpers";
import { APP } from "./ports.mjs";

const ALICE = "11111111-1111-4111-8111-111111111111";
const BINDU = "22222222-2222-4222-8222-222222222222";
const day = (ago: number) => new Date(Date.now() + 5.5 * 3_600_000 - ago * 86_400_000).toISOString().slice(0, 10);
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), page.url()).toBeLessThanOrEqual(0);
const card = (page: Page, heading: string) => page.locator(".card, section").filter({ has: page.getByRole("heading", { name: heading, exact: true }) }).last();
const statement = (lines: string[]) => ({ name: "test.csv", mimeType: "text/csv", buffer: Buffer.from(["Date,Received from,UTR,Amount,Type", ...lines].join("\n")) });
const count = async (what: string, user = ALICE) => (await sql<{ n: number }>(`select count(*) as n from ${what} where user_id = $1`, [user]))[0]!.n;

/** A new account that has just finished the first setup, with an empty price list. */
async function start(page: Page, practice = true, way?: string) {
  await onboard(page, { practice, way });
  // Prices are history that the app can never remove. Only this throwaway test database can, to start from an empty list.
  await sql("set session_replication_role = replica; delete from public.catalogue_prices where item_id in (select id from public.catalogue_items where name = 'Saree fall'); delete from public.catalogue_items where name = 'Saree fall'");
  await page.goto("/");
  await expect(page.locator(".mic")).toBeVisible();
}
async function addItem(page: Page, name: string, price: string, more: { unit?: string; group?: string; product?: boolean } = {}) {
  await button(page, "Add a product or service").click();
  if (more.product) await button(page, "Product").click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Price in rupees").fill(price);
  if (more.unit) await page.getByLabel("Price is for one").selectOption(more.unit);
  if (more.group) await page.getByLabel(/^Group, for example/).fill(more.group);
  await button(page, "Save").click();
  await expect(page.getByRole("status")).toContainText("Your price list is saved.");
}
async function say(page: Page, text: string, entries: number) {
  await page.goto("/");
  await speak(page, text);
  await expect(page.locator(".event")).toHaveCount(entries);
  await page.locator(".save-bar button").click();
  await expect(page.locator(".saved")).toBeVisible();
}
async function importFile(page: Page, file: ReturnType<typeof statement>, rows: number) {
  await page.goto("/statements/new");
  await page.locator('input[type="file"]').setInputFiles(file);
  await page.getByLabel(/^Yes, keep these lines/).check();
  await button(page, `Add ${rows} lines`).click();
  await expect(page.locator(".saved")).toBeVisible();
}
async function other(browser: Browser, email: string) {
  const page = await (await browser.newContext({ baseURL: APP, viewport: { width: 360, height: 640 } })).newPage();
  await page.addInitScript(() => localStorage.setItem("sakhibiz-language", "en"));
  await page.goto("/");
  await page.getByText("Use another account").click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password").fill("other-pass");
  await button(page, "Sign in").click();
  return page;
}

test.beforeEach(async ({ page }) => {
  await control(page);
  await clear();
  await sql("update public.profiles set practice = false where user_id = $1", [ALICE]).catch(() => {});
  await signIn(page);
});

test.afterEach(async () => {
  await sql("insert into private.demo_users (user_id) values ($1) on conflict do nothing", [BINDU]);
});

test("A: onboarding and a price list stay after a reload, with every price kept", async ({ page }) => {
  await start(page);
  await expect(page.locator(".practice")).toContainText("Practice account");
  await page.goto("/products");
  await expect(page.locator(".start-here")).toContainText("Nothing on the list yet.");
  await addItem(page, "Blouse stitching", "350", { group: "Blouses" });
  await addItem(page, "Saree fall", "90");
  await addItem(page, "Cotton bag", "120", { product: true });
  await page.reload();
  await expect(page.locator(".events .person")).toHaveText(["Blouse stitching", "Cotton bag", "Saree fall"]);
  await fits(page);
  await evidence(page, "A-price-list");
  // A new price from today on. The old one stays readable.
  await page.getByRole("button", { name: "Change: Blouse stitching" }).click();
  await page.getByLabel("Price in rupees").fill("400");
  await button(page, "Save").click();
  await expect(page.locator(".price").first()).toContainText("₹400");
  // The same name again is refused.
  await button(page, "Add a product or service").click();
  await page.getByLabel("Name", { exact: true }).fill("saree fall");
  await page.getByLabel("Price in rupees").fill("95");
  await button(page, "Save").click();
  await expect(page.locator(".notice")).toContainText("already on your list");
  await button(page, "Cancel").click();
  await page.goto("/settings");
  await expect(page.getByLabel("What kind of business?")).toHaveValue("tailoring");
  await expect(page.getByLabel("I work from home")).toBeChecked();
  const [profile] = await sql("select business_type, home_based, entry_preference, practice from public.profiles where user_id = $1", [ALICE]);
  expect(profile).toMatchObject({ business_type: "tailoring", home_based: true, entry_preference: "voice", practice: true });
});

test("B: several things in one breath, and the price list helps when no price was said", async ({ page }) => {
  await start(page);
  await page.goto("/products");
  await addItem(page, "Blouse", "350");
  await page.goto("/");
  await speak(page, "Fatima paid 500. Lakshmi paid 1000. Meena ordered a blouse for 800. I spent 200 on materials. Fatima paid 300.");
  await expect(page.locator(".event")).toHaveCount(5);
  expect(await page.locator(".event .amount").allTextContents()).toEqual(["₹500", "₹1,000", "₹800", "₹200", "₹300"]);
  // She said 800 and the list says 350. Hers counts, and the difference is shown.
  await expect(page.locator('.event[data-kind="order"]')).toContainText("Your list says ₹350 for Blouse");
  expect(await count("public.payments")).toBe(0);
  await page.locator(".save-bar button").click();
  await expect(page.locator(".saved")).toBeVisible();
  expect(await count("public.payments")).toBe(3);

  await page.goto("/");
  await speak(page, "Meena ordered 2 blouse.");
  await expect(page.locator(".event")).toHaveAttribute("data-open", "true");
  await evidence(page, "B-price-from-list");
  await page.getByRole("button", { name: /₹700, the price on your list for Blouse/ }).click();
  await expect(page.locator(".event .amount")).toHaveText("₹700");
  await page.locator(".save-bar button").click();
  await expect(page.locator(".saved")).toBeVisible();
  const orders = await sql("select total_paise, quantity_milli, list_price_paise from public.orders where user_id = $1 order by total_paise", [ALICE]);
  expect(orders).toEqual([{ total_paise: 70_000, quantity_milli: 2_000, list_price_paise: 35_000 }, { total_paise: 80_000, quantity_milli: null, list_price_paise: 35_000 }]);
  await evidence(page, "B-saved", orders);
});

test("C: a statement goes through preview, consent and decisions, and only business money counts", async ({ page }) => {
  test.setTimeout(150_000);
  await start(page);
  await page.goto("/products");
  await addItem(page, "Zip repair", "90");
  await addItem(page, "Hemming", "90");
  await say(page, "Fatima paid 500. Meena ordered a blouse for 800.", 2);

  await page.goto("/statements/new");
  const [sample] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "UPI sample" }).click()]);
  expect(sample.suggestedFilename()).toBe("SYNTHETIC-upi-history.csv");
  await page.locator('input[type="file"]').setInputFiles({ name: "SYNTHETIC-upi-history.csv", mimeType: "text/csv", buffer: readFileSync(await sample.path()) });
  await expect(page.getByText("Chosen file")).toContainText("SYNTHETIC-upi-history.csv");
  await expect(page.locator(".facts").first()).toContainText("Came in (7)₹2,530");
  await expect(page.locator(".facts").first()).toContainText("Went out (3)₹2,490");
  await page.getByText("Lines I cannot use: 3").click();
  for (const reason of ["Same reference as another line in this file", "This payment failed or was not finished", "The amount is zero"]) await expect(page.getByText(reason)).toBeVisible();
  await fits(page);
  await evidence(page, "C-preview");
  await expect(button(page, "Add 10 lines")).toBeDisabled();
  expect(await count("public.statement_rows")).toBe(0);
  await page.getByLabel(/^Yes, keep these lines/).check();
  await button(page, "Add 10 lines").click();
  await expect(page.locator(".saved")).toContainText("New lines: 10");
  // Nothing became business by itself.
  expect(await count("public.payments")).toBe(1);

  // The same payments from the bank are recognised.
  await page.goto("/statements/new");
  const bank = await (await page.request.get("/samples/SYNTHETIC-bank-statement.csv")).body();
  await button(page, "Bank").click();
  await page.locator('input[type="file"]').setInputFiles({ name: "SYNTHETIC-bank-statement.csv", mimeType: "text/csv", buffer: bank });
  await page.getByLabel(/^Yes, keep these lines/).check();
  await button(page, "Add 3 lines").click();
  await expect(page.locator(".saved")).toContainText("Already there, not added again: 7");

  await page.goto("/statements");
  await expect(page.locator(".chips .chip").first()).toContainText("To decide 13");
  await fits(page);
  await evidence(page, "C-to-decide");
  const open = async (name: string | RegExp, nth = 0) => {
    await page.goto("/statements");
    await page.locator(".rows a").filter({ hasText: name }).nth(nth).click();
    await expect(page.locator(".bank-row .facts")).toBeVisible();
  };
  // Fatima's 500 was written down before: linked, no second money.
  await open(/FATIMA.*500/s);
  await expect(page.locator(".event").first()).toContainText("The entry you already saved");
  await expect(page.locator(".event").first()).toContainText("Same name");
  await evidence(page, "C-suggestion");
  await button(page, "Yes, this is it").first().click();
  await expect(page.getByRole("status")).toContainText("Counted in your business.");
  expect(await count("public.payments")).toBe(1);
  // Meena's 200 is a part of her 800.
  await open("MEENA");
  await expect(page.locator(".event").first()).toContainText("could be a part payment");
  await button(page, "Yes, this is it").first().click();
  await expect(page.getByRole("status")).toContainText("Counted in your business.");
  // Anita's 90 is the price of two services. Both are shown; only one of them is named in the statement.
  await open("ANITA");
  await expect(page.locator(".event").filter({ hasText: "The item is in the description" })).toHaveCount(1);
  await expect(page.locator(".event").filter({ hasText: "Zip repair" })).toContainText("only from a later day");
  await expect(page.locator(".event").filter({ hasText: "Hemming" })).toBeVisible();
  await evidence(page, "C-same-price");
  await page.locator(".event").filter({ hasText: "Zip repair" }).getByRole("button", { name: "Yes, this is it" }).click();
  await page.getByLabel("Customer name").selectOption({ label: "Someone new" });
  await page.getByLabel("Name of the new customer").fill("Anita");
  await button(page, "Save").click();
  await expect(page.getByRole("status")).toContainText("Counted in your business.");
  // Household and personal.
  await open("RAVI KIRANA");
  await button(page, "Household").click();
  await expect(page.getByRole("status")).toContainText("Not counted in your business");
  await open("ANU SISTER");
  await button(page, "Personal").click();
  await expect(page.getByRole("status")).toContainText("never in a passport");
  // An expense.
  await open("PRIYA TEXTILES");
  await button(page, "Business expense").click();
  await page.getByLabel("For what").fill("lining");
  await button(page, "Count it in my business").click();
  await expect(page.getByRole("status")).toContainText("Counted in your business.");
  const [sums] = await sql("select (select sum(amount_paise)::int from public.payments where user_id = $1 and voided_at is null) as received", [ALICE]);
  expect(sums).toEqual({ received: 79_000 });
  await page.goto("/statements?view=private");
  await expect(page.locator(".rows > li")).toHaveCount(2);
  await page.goto("/statements?view=business");
  await expect(page.locator(".rows > li")).toHaveCount(4);
  // The entry knows its line.
  await page.goto("/history");
  await page.getByRole("link", { name: /Fatima/ }).first().click();
  await expect(page.locator("main")).toContainText("Matched with a line in SYNTHETIC-upi-history.csv");
  await expect(page.locator("main")).toContainText("Statement matched");
  await evidence(page, "C-entry");
});

test("C2: unclear columns and wrong files are explained, and nothing is saved", async ({ page }) => {
  await start(page);
  await page.goto("/statements/new");
  const choose = (name: string, text: string) => page.locator('input[type="file"]').setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(text) });
  await choose("x.csv", "%PDF-1.7");
  await expect(page.locator(".notice")).toContainText("cannot read this file as a table");
  await choose("x.csv", "PK\u0003\u0004");
  await expect(page.locator(".notice")).toContainText("This is an Excel file");
  await choose("order.csv", "Date,Details,Amount,Type\n01/02/2026,Ravi,20,CR\n02/03/2026,Ravi,20,CR");
  await expect(page.getByText("How should I read 01/02/2026?")).toBeVisible();
  await evidence(page, "C-date-order");
  await button(page, "Day first, then month").click();
  await expect(page.locator(".rows li").first()).toContainText("1 Feb");
  await choose("columns.csv", "When,What,How much,Way\n13/02/2026,Ravi,20,CR");
  await expect(page.getByText("I do not know which column is the date.")).toBeVisible();
  await page.getByLabel("Date", { exact: true }).selectOption({ label: "When" });
  await page.getByLabel("Description").selectOption({ label: "What" });
  await page.getByLabel("Amount", { exact: true }).selectOption({ label: "How much" });
  await page.getByLabel("Type", { exact: true }).selectOption({ label: "Way" });
  await button(page, "Read the file with these columns").click();
  await expect(page.locator(".rows li")).toHaveCount(1);
  expect(await count("public.statement_rows")).toBe(0);
});

test("D: ₹90 from Shaker stays undecided until she says what it was", async ({ page }) => {
  await start(page);
  await importFile(page, statement([`${day(1)},SHAKER,412345678901,90,CR`]), 1);
  await page.goto(`/reports?from=${day(1)}&to=${day(0)}`);
  await expect(page.locator(".waiting")).toContainText("Bank and UPI lines to decide: 1");
  await expect(page.locator(".waiting")).toContainText("₹90 came in");
  expect(await page.locator(".tiles .amount").first().textContent()).toBe("₹0");
  await page.locator(".waiting").click();
  await page.locator(".rows a").click();
  await expect(page.locator(".ask")).toHaveText("₹90 came from SHAKER. What was it for?");
  await expect(page.getByRole("heading", { name: "It could be this" })).toHaveCount(0);
  await fits(page);
  await evidence(page, "D-shaker");
  await button(page, "I do not know it").click();
  await expect(page.getByRole("status")).toContainText("It is not counted yet.");
  await button(page, "Later").click();
  await expect(page.locator(".tag")).toHaveText("For later");
  expect(await count("public.payments")).toBe(0);
  // Now she knows. The sale is an order and its payment, so nothing is counted twice.
  await button(page, "I sold something").click();
  await page.getByLabel("Name of the new customer").fill("Shaker");
  await page.getByLabel("For what").fill("button repair");
  await button(page, "Count it in my business").click();
  await expect(page.getByRole("status")).toContainText("Counted in your business.");
  await page.goto(`/reports?from=${day(1)}&to=${day(0)}`);
  await expect(page.locator(".waiting")).toHaveCount(0);
  await expect(page.locator(".tiles .amount").first()).toHaveText("₹90");
  // Taking the entry back opens the line again.
  const [turn] = await sql<{ id: string }>("select id from public.turns where user_id = $1 and kind = 'payment' and status = 'confirmed'", [ALICE]);
  await page.goto(`/history/${turn!.id}`);
  await page.getByRole("button", { name: /^This is wrong/ }).first().click();
  await page.getByLabel("I tapped by mistake").check();
  await button(page, "Take it back").click();
  await expect(page.locator("main")).toContainText("Taken back");
  await page.goto("/statements");
  await expect(page.locator(".rows .tag")).toHaveText("Not decided");
});

test("E: every figure of the dashboard equals a sum worked out on its own", async ({ page }) => {
  await start(page);
  await page.goto("/products");
  await addItem(page, "Blouse", "800", { group: "Blouses" });
  await say(page, "Meena ordered a blouse for 800 and gave 200. Lakshmi ordered a blouse for 800. Fatima paid 500 for saree fall. I spent 150 on thread. I spent 60 on transport.", 6);
  const [own] = await sql<Record<string, number>>(
    `select (select coalesce(sum(total_paise), 0)::int from public.orders where user_id = $1 and status <> 'cancelled') as sales,
            (select coalesce(sum(amount_paise), 0)::int from public.payments where user_id = $1 and voided_at is null) as received,
            (select coalesce(sum(amount_paise), 0)::int from public.turns where user_id = $1 and kind = 'expense' and status = 'confirmed') as spent`, [ALICE]);
  const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;
  await page.goto(`/reports?from=${day(6)}&to=${day(0)}`);
  await expect(page.locator(".trend")).toBeVisible();
  const compare = page.locator("main");
  for (const paise of [own!.sales, own!.received, own!.spent]) await expect(compare).toContainText(rupees(paise!));
  await expect(page.locator(".trend .readout")).toContainText(`Money received: ${rupees(own!.received!)}`);
  await expect(card(page, "Sales of services")).toContainText("Blouse");
  await expect(card(page, "Sales by group")).toContainText("Blouses");
  await expect(compare).toContainText("Nothing was saved for those days");
  await fits(page);
  await evidence(page, "E-dashboard", own);
  // Days without a record are empty, and are not shown as a fall to zero.
  await page.goto(`/reports?from=${day(400)}&to=${day(395)}`);
  await expect(page.locator(".trend")).toHaveCount(0);
  await expect(page.locator(".tiles .amount").first()).toHaveText("₹0");
});

test("F: a bill with its photo, then a reviewer who sees only what she shares", async ({ page, browser }) => {
  test.setTimeout(150_000);
  await start(page);
  await say(page, "Fatima paid 500. Lakshmi paid 1000.", 2);
  await page.goto("/bill");
  await page.locator('input[type="file"]').setInputFiles({ name: "bill.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 invented bill") });
  await expect(page.getByText("the photo is sent to Google's Gemini")).toBeVisible();
  await button(page, "Read the bill for me").click();
  await expect(page.getByLabel("Amount in rupees")).toHaveValue("850");
  // There was no clear date on the bill, so she is asked.
  await button(page, "Save this expense").click();
  await expect(page.locator(".notice")).toContainText("Which day was this?");
  await page.getByLabel("Date", { exact: true }).fill(day(0));
  await evidence(page, "F-bill");
  await button(page, "Save this expense").click();
  await expect(page.locator(".saved")).toContainText("₹850");

  await page.goto("/share");
  await button(page, "Share entries").click();
  await page.getByLabel("Code of the reviewer").fill("NOBODY-1");
  await button(page, "Find this person").click();
  await expect(page.locator(".notice")).toContainText("Nobody has this code.");
  await page.getByLabel("Code of the reviewer").fill("chitra-1");
  await button(page, "Find this person").click();
  await expect(page.locator(".person")).toContainText("Chitra");
  await page.getByLabel("What is it for?").fill("Group loan");
  await page.locator(".pickable label").filter({ hasText: "Fatima" }).click();
  await page.locator(".pickable label").filter({ hasText: "Materials" }).click();
  await page.getByLabel("Photos and bills of these entries").check();
  await expect(button(page, "Share 2 entries")).toBeDisabled();
  await page.getByLabel(/^I agree that Chitra may see these 2 entries/).check();
  await fits(page);
  await evidence(page, "F-share");
  await button(page, "Share 2 entries").click();
  await expect(page.getByRole("status")).toContainText("can see these entries now");

  const chitra = await other(browser, "reviewer@example.com");
  await expect(chitra).toHaveURL(/\/review$/);
  await expect(chitra.locator(".code-word")).toHaveText("CHITRA-1");
  await evidence(chitra, "F-review-queue");
  await chitra.getByRole("link", { name: /Saroja Tailors/ }).click();
  await expect(chitra.locator(".owed li")).toHaveCount(2);
  await expect(chitra.locator("main")).not.toContainText("Fatima");
  await expect(chitra.locator("main")).not.toContainText("Lakshmi");
  await expect(chitra.locator("main")).not.toContainText("₹1,000");
  await fits(chitra);
  await chitra.locator(".owed a").filter({ hasText: "Money received" }).click();
  await chitra.getByRole("button", { name: /^I do not agree/ }).click();
  await button(chitra, "Send that I do not agree").click();
  await expect(chitra.locator(".notice")).toContainText("Please write a few words");
  await chitra.getByLabel("Write why, for the owner").fill("Was it not 400?");
  await button(chitra, "Send that I do not agree").click();
  await expect(chitra.getByRole("status")).toContainText("Your answer is saved.");
  const disputed = chitra.url();
  await evidence(chitra, "F-review");
  await chitra.goto("/review");
  await chitra.getByRole("link", { name: /Saroja Tailors/ }).click();
  await chitra.locator(".owed a").filter({ hasText: "Expense" }).click();
  const [document] = await Promise.all([chitra.waitForEvent("download"), chitra.getByRole("link", { name: /^Open the document/ }).click()]);
  expect(readFileSync(await document.path()).toString()).toContain("invented bill");
  await chitra.getByRole("button", { name: /^This looks personal/ }).click();
  await chitra.getByLabel("Write why, for the owner").fill("Is this for your own house?");
  await button(chitra, "Send that it looks personal").click();
  await expect(chitra.getByRole("status")).toBeVisible();
  // A reviewer has no business pages, and can change nothing.
  await chitra.goto("/reports");
  await expect(chitra).toHaveURL(/\/review$/);
  const [turn] = await sql<{ id: string }>("select id from public.turns where user_id = $1 and kind = 'payment' and status = 'confirmed' limit 1", [ALICE]);
  expect((await chitra.request.get(`/history/${turn!.id}`)).url()).toContain("/review");
  expect((await chitra.request.post(`/api/turns/${turn!.id}/reverse`, { data: { reason: "mistake", balancePaise: null, advancePaise: null } })).ok()).toBe(false);

  // She sees it, answers, and no passport is made while something looks personal.
  await page.goto("/share");
  await expect(page.locator(".needs")).toContainText("Need an answer: 2");
  await expect(page.locator("main")).toContainText("Was it not 400?");
  await evidence(page, "F-answers");
  await page.goto("/passport");
  await expect(page.locator(".notice")).toContainText("looks personal");
  await expect(button(page, "Sign and make it")).toHaveCount(0);
  await page.goto("/share");
  await page.getByLabel("Your answer").first().fill("It was 500, I have the slip.");
  await button(page, "Send the answer").first().click();
  await expect(page.locator(".needs")).toContainText("Need an answer: 1");
  // The reviewer looks again and attests.
  await chitra.goto(disputed);
  await chitra.getByRole("button", { name: /^I attest it/ }).click();
  await button(chitra, "Attest this entry").click();
  await expect(chitra.getByRole("status")).toContainText("Your answer is saved.");
  // She ends the sharing. The reviewer is shut out at once.
  await page.goto("/share");
  await button(page, "Stop sharing").click();
  await button(page, "Stop sharing").click();
  await expect(page.locator("main")).toContainText("You ended this");
  await chitra.goto(disputed);
  await expect(chitra.locator("main")).not.toContainText("₹500");
  expect((await chitra.request.post("/api/reviews", { data: { shareId: disputed.split("/").at(-2), turnId: disputed.split("/").at(-1), outcome: "attested", note: null } })).status()).toBe(404);
  await chitra.context().close();
  await page.goto("/activity");
  await expect(page.locator("main")).toContainText("Entries were shared with a reviewer");
  await fits(page);
  await evidence(page, "F-activity");
});

test("G: a signed passport shows only what she chose, and a changed copy is found", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await start(page);
  await say(page, "Fatima paid 500. Meena ordered a blouse for 800. I spent 200 on materials.", 3);
  await page.goto("/passport");
  await button(page, "My self-help group").click();
  await expect(page.getByLabel(/^Expenses and what is left/)).not.toBeChecked();
  await page.getByLabel(/^What customers still owe/).uncheck();
  await expect(button(page, "Sign and make it")).toBeDisabled();
  await page.getByLabel(/^I have looked at the figures/).check();
  await fits(page);
  await evidence(page, "G-choose");
  await button(page, "Sign and make it").click();
  await expect(page.getByRole("status")).toContainText("Your passport is ready.");
  await expect(page.locator(".qr")).toBeVisible();
  await fits(page);
  await evidence(page, "G-passport");
  const get = async (label: string) => {
    const [file] = await Promise.all([page.waitForEvent("download"), button(page, label).first().click()]);
    return { name: file.suggestedFilename(), body: readFileSync(await file.path()) };
  };
  const pdf = await get("Download PDF");
  expect(pdf.body.subarray(0, 5).toString()).toBe("%PDF-");
  const json = (await get("Download the signed file (JSON)")).body.toString();
  expect(json).not.toMatch(/Fatima|Meena/);
  const document = JSON.parse(json) as { payload: { claims: Record<string, { receivedPaise?: number }>; notDisclosed: string[]; synthetic: boolean } };
  expect(document.payload.claims.received!.receivedPaise).toBe(50_000);
  expect(document.payload.notDisclosed).toEqual(["spending", "outstanding", "products"]);
  expect(document.payload.synthetic).toBe(true);

  // Someone who gets it is not signed in.
  const stranger = await (await browser.newContext({ baseURL: APP, viewport: { width: 360, height: 640 } })).newPage();
  await stranger.addInitScript(() => localStorage.setItem("sakhibiz-language", "en"));
  const address = (await page.getByRole("link", { name: "Open the check page" }).first().getAttribute("href"))!;
  const check = async (text: string) => {
    await stranger.goto("/verify");
    await stranger.locator('input[type="file"]').setInputFiles({ name: "passport.json", mimeType: "application/json", buffer: Buffer.from(text) });
    await expect(stranger.locator(".verdict")).toBeVisible();
    return stranger.locator(".verdict .ask").textContent();
  };
  await stranger.goto(address);
  await expect(stranger.locator(".verdict")).toContainText("Valid");
  await expect(stranger.locator("main")).toContainText("Saroja Tailors");
  await expect(stranger.locator("main")).not.toContainText("Fatima");
  await expect(stranger.locator("main")).toContainText("SYNTHETIC DATA");
  await fits(stranger);
  await evidence(stranger, "G-valid");
  expect(await check(json)).toContain("Valid");
  expect(await check(json.replace("50000", "95000"))).toContain("Changed");
  await evidence(stranger, "G-changed");
  expect(await check("{}")).toContain("Cannot be read");
  await stranger.goto("/verify/44444444-4444-4444-8444-444444444444");
  await expect(stranger.locator(".verdict")).toContainText("Not found");

  // A newer one for the same purpose replaces it. Then she withdraws the newer one.
  await button(page, "My self-help group").click();
  await page.getByLabel(/^I have looked at the figures/).check();
  await button(page, "Sign and make it").click();
  await expect(page.locator("main")).toContainText("Replaced by a newer one");
  expect(await check(json)).toContain("Replaced by a newer one");
  await button(page, "Withdraw this passport").first().click();
  await button(page, "Withdraw this passport").first().click();
  await expect(page.locator("main")).toContainText("Withdrawn");
  const [last] = await sql<{ id: string }>("select id from public.passports where user_id = $1 and revoked_at is not null", [ALICE]);
  await stranger.goto(`/verify/${last!.id}`);
  await expect(stranger.locator(".verdict")).toContainText("Withdrawn");
  await expect(stranger.locator("main")).not.toContainText("Saroja");
  await stranger.context().close();
});

test("H: signed out, every page and address is closed, and another owner finds nothing", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await start(page);
  await say(page, "Fatima paid 500.", 1);
  await importFile(page, statement([`${day(1)},SHAKER,412345678901,90,CR`]), 1);
  const [row] = await sql<{ id: string }>("select id from public.statement_rows where user_id = $1", [ALICE]);
  const [turn] = await sql<{ id: string }>("select id from public.turns where user_id = $1 and status = 'confirmed' limit 1", [ALICE]);
  await clear(BINDU);
  // For once an account with real records, not one named for practice.
  await sql("delete from private.demo_users where user_id = $1", [BINDU]);
  const bindu = await other(browser, "other@example.com");
  await start(bindu, false);
  await expect(bindu.locator(".practice")).toHaveCount(0);
  for (const address of [`/statements/${row!.id}`, `/history/${turn!.id}`]) {
    await bindu.goto(address);
    await expect(bindu.locator("body")).toContainText("This record was not found.");
  }
  expect((await bindu.request.post(`/api/statements/rows/${row!.id}`, { data: { do: "set", language: "en", state: "personal" } })).status()).toBe(404);
  expect((await bindu.request.post("/api/shares", { data: { action: "create", code: "CHITRA-1", purpose: "x", turnIds: [turn!.id], documents: true, names: true, days: 7, agreed: true } })).ok()).toBe(false);
  await bindu.goto("/statements");
  await expect(bindu.locator(".rows li")).toHaveCount(0);
  // A page for reviewers is not there for someone who is none.
  await bindu.goto("/review");
  await expect(bindu).not.toHaveURL(/\/review/);
  await bindu.context().close();

  const pages = ["/", "/today", "/statements", "/statements/new", `/statements/${row!.id}`, "/reports", "/more", "/products", "/customers", "/history", `/history/${turn!.id}`, "/bill", "/assist", "/share", "/passport", "/activity", "/settings", "/review"];
  await page.goto("/settings");
  await button(page, "Sign out").click();
  await expect(page).toHaveURL(/sign-in/);
  for (const address of pages) {
    await page.goto(address);
    await expect(page, address).toHaveURL(/sign-in/);
  }
  for (const address of ["/api/statements", "/api/bill", "/api/products", "/api/profile", "/api/shares", "/api/reviews", "/api/passports", "/api/batch", `/api/statements/rows/${row!.id}`]) {
    expect((await page.request.post(address, { data: {} })).status(), address).toBe(401);
  }
  // And back in, everything is still there.
  await signIn(page);
  await expect(page.locator(".mic")).toBeVisible();
  await page.goto("/statements");
  await expect(page.locator(".rows li")).toHaveCount(1);
});

test("one question at a time leads to the same list", async ({ page }) => {
  await start(page, true, "Step by step");
  await page.goto("/products");
  await addItem(page, "Blouse", "350");
  await page.goto("/");
  await page.getByRole("link", { name: "Help me step by step" }).click();
  await button(page, "I got an order").click();
  await page.getByLabel("Name of the new customer").fill("Meena");
  await button(page, "Next").click();
  await page.getByRole("button", { name: /^Blouse/ }).click();
  await page.getByLabel(/^How many/).fill("2");
  await evidence(page, "assist-item");
  await button(page, "Next").click();
  await expect(page.getByLabel("Full price in rupees")).toHaveValue("700");
  await button(page, "Next").click();
  await page.getByLabel("Advance received (if any)").fill("100");
  await button(page, "Next").click();
  await fits(page);
  await button(page, "Today").click();
  await expect(page.locator(".event")).not.toHaveCount(0);
  await expect(page.locator(".event").first()).toContainText("Quantity: 2 piece");
  expect(await count("public.orders")).toBe(0);
  await page.locator(".save-bar button").click();
  await expect(page.locator(".saved")).toBeVisible();
  expect(await count("public.orders")).toBe(1);
});

for (const [name, code] of [["ಕನ್ನಡ", "kn"], ["हिन्दी", "hi"], ["English", "en"]] as const) {
  test(`every new page fits a phone in ${name}`, async ({ page }) => {
    test.setTimeout(150_000);
    await start(page);
    await page.goto("/products");
    await addItem(page, "Blouse", "350");
    await say(page, "Fatima paid 500. Meena ordered a blouse for 800. I spent 200 on materials.", 3);
    await importFile(page, statement([`${day(1)},SHAKER,412345678901,90,CR`, `${day(1)},PRIYA,412345678902,1250.50,DR`]), 2);
    const [row] = await sql<{ id: string }>("select id from public.statement_rows where user_id = $1 order by amount_paise limit 1", [ALICE]);
    await page.goto("/");
    await button(page, name).click();
    await expect(button(page, name)).toHaveAttribute("aria-pressed", "true");
    for (const address of ["/more", "/products", "/statements", "/statements/new", `/statements/${row!.id}`, "/reports", "/share", "/passport", "/activity", "/bill", "/assist", "/settings", "/verify"]) {
      await page.goto(address);
      await page.waitForTimeout(150);
      await fits(page);
      const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("main button, main a, main select, main input:not([type=file]):not([type=checkbox]):not([type=radio])")]
        .filter((one) => one.offsetParent && !one.closest("p, li .small, details:not([open]) > :not(summary)") && one.getBoundingClientRect().height < 40).map((one) => `${one.tagName} ${one.textContent}`.slice(0, 60)));
      expect(small, address).toEqual([]);
      await evidence(page, `look-${code}-${address.slice(1).replaceAll("/", "-").replace(/[0-9a-f-]{36}/, "row")}`);
      if (code !== "en") {
        const english = await page.evaluate(() => document.querySelector("main")!.innerText.match(/\b(?:the|your|with|and|this|save|choose|from|not|entry|business)\b/gi));
        expect(english, address).toBeNull();
      }
    }
  });
}
