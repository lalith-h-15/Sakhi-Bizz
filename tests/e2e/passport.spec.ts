// The whole journey of a new user, from an empty account to receipts and reports, in a real browser.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { sql } from "./database";
import { button, clear, control, evidence, seed, signIn, speak, write, onboard } from "./helpers";
import { APP } from "./ports.mjs";

const CAROL = "22222222-2222-4222-8222-222222222222";
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
const events = (page: Page) => page.locator(".event");
async function saveAll(page: Page) {
  await page.locator(".save-bar button").click();
  await expect(page.locator(".saved")).toBeVisible();
}
async function download(page: Page, name: string) {
  const [file] = await Promise.all([page.waitForEvent("download"), button(page, name).first().click()]);
  return { name: file.suggestedFilename(), body: readFileSync(await file.path()) };
}
const amounts = async (page: Page, address: string) => {
  await page.goto(address);
  return page.locator(".tiles .amount").allTextContents();
};

test.beforeEach(async ({ page }) => {
  await control(page);
  await clear();
  await signIn(page);
});

test("from an empty account to a receipt, a report and another account that sees nothing", async ({ page, browser }) => {
  test.setTimeout(90_000);
  // 1. A new user chooses a language and gives a name. There is not one invented record.
  await expect(page.getByRole("heading", { name: "Welcome to SakhiBiz" })).toBeVisible();
  await evidence(page, "01-welcome");
  await onboard(page);
  await page.goto("/");
  await expect(page.locator(".start-here")).toContainText("Your business journey starts here.");
  await fits(page);
  await evidence(page, "02-empty-account");
  await page.goto("/today");
  await expect(page.locator(".total .amount")).toHaveText("₹0");
  await page.goto("/customers");
  await expect(page.locator(".start-here")).toContainText("No customers yet.");
  await page.goto("/history");
  await expect(page.locator(".entries li")).toHaveCount(0);

  // 2. Five events in one recording.
  await page.goto("/");
  await control(page, { transcript: "Fatima paid 500. Lakshmi paid 1000. Meena ordered a blouse for 800. I spent 200 on materials. Fatima paid 300." });
  await page.locator(".mic").click();
  await expect(page.locator('.mic[data-phase="listening"]')).toBeVisible();
  await page.waitForTimeout(900);
  await evidence(page, "03-recording");
  await page.locator(".mic").click();
  await expect(page.locator(".state")).toHaveText("Turning your voice into words…");
  await evidence(page, "04-into-words");
  await expect(events(page)).toHaveCount(5);
  await expect(page.locator(".transcript")).toContainText("Fatima paid 500.");
  expect(await events(page).locator(".amount").allTextContents()).toEqual(["₹500", "₹1,000", "₹800", "₹200", "₹300"]);
  await expect(button(page, "Save 5 entries")).toBeEnabled();
  await fits(page);
  await evidence(page, "05-review-list");
  // Nothing is in the book yet, and the list survives a reload.
  expect(await sql("select 1 from public.payments where user_id = '11111111-1111-4111-8111-111111111111'")).toEqual([]);
  await page.reload();
  await expect(events(page)).toHaveCount(5);

  // 3. She corrects one amount and saves.
  await button(page, "Change: Money received, Lakshmi").click();
  await page.getByLabel("Amount in rupees").fill("1,100");
  await button(page, "Save").click();
  await expect(events(page).nth(1).locator(".amount")).toHaveText("₹1,100");
  await saveAll(page);
  await expect(page.locator(".saved")).toContainText("5 entries saved");
  await evidence(page, "06-saved");

  // 4. Meena comes back and pays in parts. One known customer with one order needs no list.
  await page.goto("/");
  await write(page, "Meena paid 300 for blouse");
  await expect(page.locator(".confirm dd").last()).toHaveText("₹500");
  await evidence(page, "07-single-payment");
  await button(page, "Confirm").click();
  await expect(page.locator(".saved")).toContainText("Still owes ₹500");

  // 5. An unclear event asks, and the clear one can be saved without it.
  await page.goto("/");
  await write(page, "Laxmi paid 50. I spent 40 on thread");
  await expect(page.locator(".ask")).toHaveText("Is Laxmi one of these customers, or someone new?");
  await evidence(page, "08-question");
  await button(page, "Save this entry").click();
  await expect(page.locator(".saved")).toContainText("The rest is still waiting below.");
  await button(page, "Lakshmi").click();
  await expect(page.locator(".ask")).toHaveCount(0);
  await saveAll(page);

  // 6. The figures of today, added up by the database.
  expect(await amounts(page, "/reports")).toEqual(["₹2,250", "₹800", "₹500", "₹240"]);
  await fits(page);
  await evidence(page, "09-daily-report");
  await page.goto("/customers?q=laxmi");
  await page.getByRole("link", { name: /Lakshmi/ }).click();
  await expect(page.locator("main")).toContainText("Also called: Laxmi");
  await evidence(page, "10-customer");

  // 7. Search, detail, receipt.
  await page.goto("/history");
  await expect(page.locator(".entries li")).toHaveCount(8);
  await evidence(page, "11-history");
  await page.getByRole("searchbox").fill("meena");
  await button(page, "Search").click();
  await expect(page.locator(".entries li")).toHaveCount(2);
  await page.locator(".entries li").first().getByRole("link").click();
  await expect(page.getByRole("heading", { name: "Money received" })).toBeVisible();
  await expect(page.locator("main")).toContainText("Meena paid 300 for blouse");
  await expect(page.locator("main")).toContainText("Self-reported");
  await evidence(page, "12-entry");
  const receipt = await download(page, "Download receipt");
  expect(receipt.name).toMatch(/^sakhibiz-receipt-SB-[0-9A-F]{6}-0001\.pdf$/);
  expect(receipt.body.subarray(0, 5).toString()).toBe("%PDF-");

  // 8. Report files.
  await page.goto("/reports");
  expect((await download(page, "Download PDF")).body.subarray(0, 5).toString()).toBe("%PDF-");
  const sheet = (await download(page, "Download for Excel")).body.toString("utf8");
  expect(sheet).toContain('"Money received",2250');

  // 9. A wrong entry is taken back. It stays visible and no longer counts.
  await page.goto("/history?kind=expense");
  await page.locator(".entries li").first().getByRole("button").click();
  await page.getByLabel("I tapped by mistake").check();
  await button(page, "Take it back").click();
  await expect(page.getByRole("status")).toContainText("Taken back.");
  expect(await amounts(page, "/reports")).toEqual(["₹2,250", "₹800", "₹500", "₹200"]);
  await page.goto("/history?kind=reversed");
  await expect(page.locator(".entries li")).toHaveCount(1);

  // 10. Another account sees none of it, also not with the addresses of these records.
  const [payment] = await sql<{ id: string; customer: string }>("select id, customer_id as customer from public.turns where user_id = '11111111-1111-4111-8111-111111111111' and kind = 'payment' and status = 'confirmed' limit 1");
  await clear(CAROL);
  const stranger = await (await browser.newContext({ baseURL: APP })).newPage();
  await stranger.addInitScript(() => localStorage.setItem("sakhibiz-language", "en"));
  await stranger.goto("/");
  await stranger.getByText("Use another account").click();
  await stranger.getByLabel("Email", { exact: true }).fill("other@example.com");
  await stranger.getByLabel("Password").fill("other-pass");
  await button(stranger, "Sign in").click();
  await expect(stranger.getByRole("heading", { name: "Welcome to SakhiBiz" })).toBeVisible();
  for (const address of [`/customers/${payment!.customer}`, `/history/${payment!.id}`]) {
    await stranger.goto(address);
    await expect(stranger.locator("body")).toContainText("This record was not found.");
  }
  expect((await stranger.request.post(`/api/receipts/${payment!.id}`)).status()).toBe(404);
  expect((await stranger.request.get(`/api/reports/download?file=customer&customer=${payment!.customer}`)).status()).toBe(404);
  await stranger.goto("/history");
  await expect(stranger.locator(".entries li")).toHaveCount(0);
  await stranger.context().close();

  // 11. She signs out, and the pages are closed.
  await page.goto("/settings");
  await button(page, "Sign out").click();
  await expect(page).toHaveURL(/sign-in/);
  await page.goto("/history");
  await expect(page).toHaveURL(/sign-in/);
});

for (const [name, code, words, title] of [
  ["ಕನ್ನಡ", "kn", "ಮೀನಾ ಎಂಟುನೂರಕ್ಕೆ ಬ್ಲೌಸ್ ಆರ್ಡರ್ ಮಾಡಿ ಇನ್ನೂರು ಕೊಟ್ಟರು. ನಾನು ದಾರಕ್ಕೆ ನೂರು ಖರ್ಚು ಮಾಡಿದೆ.", "ದಯವಿಟ್ಟು ನೋಡಿ"],
  ["हिन्दी", "hi", "फ़ातिमा ने पाँच सौ दिए। लक्ष्मी ने आठ सौ का ब्लाउज़ ऑर्डर किया।", "ज़रा देख लीजिए"],
] as const) {
  test(`the whole way in ${name}, without one English sentence on the screen`, async ({ page }) => {
    await button(page, name).click();
    // What she writes herself is in her own language too.
    const own = code === "kn" ? "ಸರೋಜ" : "सरोज";
    await onboard(page, { name: own, owner: own, item: own });
    await page.goto("/");
    await expect(page.locator(".mic")).toBeVisible();
    await evidence(page, `${code}-1-talk`);
    await speak(page, words);
    await expect(page.locator(".review h2")).toHaveText(title);
    await fits(page);
    await evidence(page, `${code}-2-review`);
    await saveAll(page);
    await evidence(page, `${code}-3-saved`);
    for (const path of ["/today", "/customers", "/history", "/reports", "/reports?period=lastYear", "/passport", "/settings", "/check"]) {
      await page.goto(path);
      await fits(page);
      // Only names that are the same everywhere may be in English letters.
      const text = (await page.locator("body").innerText()).replace(/SakhiBiz|English|UPI|PDF|Excel|Sarvam|Google Gemini|blouse|thread|Permissions/g, "");
      expect(text, path).not.toMatch(/[A-Za-z]{3,}/);
      await evidence(page, `${code}-4${path.replaceAll(/[/?=]/g, "-")}`);
    }
  });
}

test("an order moves from new to finished, and can be cancelled with its money kept visible", async ({ page }) => {
  await onboard(page);
  await page.goto("/");
  await write(page, "Meena ordered a lehenga for 2000 and gave 500");
  await expect(events(page)).toHaveCount(2);
  await saveAll(page);
  await page.goto("/customers");
  await page.getByRole("link", { name: /Meena/ }).click();
  await expect(page.locator(".orders li")).toContainText("Still owes ₹1,500");
  await button(page, "Order finished: lehenga").click();
  await expect(events(page)).toContainText("Order finished");
  await saveAll(page);
  await page.goto("/");
  await button(page, "Fill in a form").click();
  await page.getByLabel("What happened?").selectOption("order_cancel");
  await page.getByLabel("Customer name").fill("Meena");
  await page.getByLabel("For what").fill("lehenga");
  await button(page, "Add to the list").click();
  await expect(events(page)).toContainText("₹500 kept as an advance");
  await saveAll(page);
  await write(page, "I gave 500 back to Meena");
  await saveAll(page);
  await page.goto("/customers");
  await page.getByRole("link", { name: /Meena/ }).click();
  await expect(page.locator(".total .facts dd")).toHaveText(["₹0", "₹500", "₹500"]);
  await expect(page.locator(".orders li")).toContainText("Cancelled");
  await expect(page.locator(".entries .kind").first()).toHaveText("Money given back");
});

test("the form works without any AI, for another day, and older days can be looked at", async ({ page }) => {
  await onboard(page);
  await page.goto("/");
  const day = await page.evaluate(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(Date.now() - 86_400_000));
  await control(page, { ai: "down" });
  await button(page, "Fill in a form").click();
  await button(page, "Add to the list").click();
  await expect(page.getByRole("alert").filter({ hasText: "customer's name" })).toBeVisible();
  await page.getByLabel("What happened?").selectOption("order");
  await page.getByLabel("Customer name").fill("Asha");
  await page.getByLabel("For what").fill("saree fall");
  await page.getByLabel("Full price in rupees").fill("₹1,250.50");
  await page.getByLabel("Advance received (if any)").fill("250");
  await page.getByLabel("Date").fill(day);
  await evidence(page, "13-form");
  await button(page, "Add to the list").click();
  await expect(events(page)).toHaveCount(2);
  await saveAll(page);
  expect((await control(page)).aiCalls).toEqual([]);

  expect(await amounts(page, "/reports?period=today")).toEqual(["₹0", "₹0", "₹1,000.50", "₹0"]);
  await page.getByRole("link", { name: "Earlier" }).click();
  await expect(page.locator(".tiles .amount")).toHaveText(["₹250", "₹1,250.50", "₹1,000.50", "₹0"]);
  await evidence(page, "14-day-before");
  await page.goto("/reports?from=2024-01-01&to=2024-12-31");
  await expect(page.locator(".start-here")).toHaveText("Nothing happened in this period.");
  await page.goto("/reports?from=2030-01-01&to=2020-01-01");
  await expect(page.locator(".notice")).toContainText("Those dates do not work");
});

test("a photo of a bill marks an entry as document added, and other files are refused", async ({ page }) => {
  await onboard(page);
  await page.goto("/");
  await write(page, "I spent 90 on transport");
  await saveAll(page);
  await page.goto("/history");
  await page.locator(".entries li").first().getByRole("link").click();
  const file = page.locator('input[type="file"]');
  await file.setInputFiles({ name: "bill.pdf", mimeType: "application/pdf", buffer: Buffer.from("<script>alert(1)</script>") });
  await expect(page.locator(".notice")).toContainText("could not be added");
  await file.setInputFiles("public/icon-512.png");
  await expect(page.getByRole("status")).toHaveText("The document was added.");
  await expect(page.locator("main")).toContainText("SakhiBiz does not check what is in it.");
  const [{ id }] = (await sql<{ id: string }>("select id from public.evidence_records order by added_at desc limit 1")) as [{ id: string }];
  const document = await page.request.get(`/api/documents/${id}`);
  expect(document.headers()).toMatchObject({ "content-type": "image/jpeg", "content-disposition": expect.stringContaining("attachment") });

  await page.goto("/passport");
  await expect(page.locator(".proofs .owes")).toHaveText(["0", "1", "0", "0"]);
  // The file is only made after she agrees.
  await page.getByText("Summary without a signature").click();
  await expect(button(page, "Download PDF")).toBeDisabled();
  await page.getByRole("checkbox").check();
  await evidence(page, "15-passport");
  expect((await download(page, "Download PDF")).name).toMatch(/^SYNTHETIC-sakhibiz-passport-/);
});

test("a recording is never lost: refused format, service down, then the same clip again", async ({ page }) => {
  await onboard(page);
  await page.goto("/");
  await speak(page, "Zoya paid 100", { mode: "wav-only" });
  // The phone converted it by itself.
  await expect(events(page)).toHaveCount(1);
  const sent = (await control(page)).calls as { type: string }[];
  expect(sent.map(({ type }) => type)).toEqual(["audio/webm", "audio/wav"]);
  await button(page, "Leave everything out").click();

  await speak(page, "Zoya paid 100", { mode: "down" });
  await expect(page.locator(".notice")).toContainText("Your recording is still here.");
  await expect(page.locator("audio")).toBeVisible();
  await evidence(page, "16-service-down");
  await control(page, { transcript: "Zoya paid 100" });
  await button(page, "Try the same recording again").click();
  await expect(events(page)).toHaveCount(1);

  // Corrected words take the place of the old ones, not a second line.
  await button(page, "Fix the words").click();
  await page.locator("#typed").fill("Zoya paid 150");
  await button(page, "Use this text").click();
  await expect(events(page).locator(".amount")).toHaveText("₹150");
});

test("when the first AI model has reached its limit, the second one answers", async ({ page }) => {
  await onboard(page);
  await page.goto("/");
  await control(page, { ai: "first-busy" });
  await write(page, "Zoya paid 100");
  await expect(events(page)).toHaveCount(1);
  expect(((await control(page)).aiCalls as { model: string }[]).map(({ model }) => model)).toEqual(["gemini-3.5-flash", "gemini-3.5-flash-lite"]);
});

test("a lost answer or a second phone never saves twice", async ({ page, context }) => {
  await onboard(page);
  await page.goto("/");
  await write(page, "Zoya paid 100. I spent 30 on thread");
  await expect(events(page)).toHaveCount(2);
  const second = await context.newPage();
  await second.goto("/");
  await expect(events(second)).toHaveCount(2);
  await page.route("**/api/batch", async (route) => {
    await route.fetch();
    await route.abort();
  }, { times: 1 });
  await page.locator(".save-bar button").click();
  await expect(page.locator(".review .notice")).toContainText("could not check if this was saved");
  await saveAll(page);
  await expect(page.locator(".saved")).toContainText("already saved");
  // The other phone still shows the old list. Saving it there says that it is done, and adds nothing.
  await second.locator(".save-bar button").click();
  await expect(second.locator(".saved")).toContainText("already saved");
  await page.goto("/history");
  await expect(page.locator(".entries li")).toHaveCount(2);
});

test("a personal expense is not taken as business without asking", async ({ page }) => {
  await onboard(page);
  await page.goto("/");
  await write(page, "I spent 90 on vegetables for home");
  await expect(page.locator(".ask")).toHaveText("Was this for your business, or personal?");
  await expect(page.locator(".save-bar button")).toBeDisabled();
  await button(page, "Personal, leave it out").click();
  await expect(events(page)).toHaveCount(0);
});

test("the microphone check names the step that fails", async ({ page }) => {
  await onboard(page);
  await page.goto("/");
  await page.goto("/check");
  await control(page, { transcript: "one two three" });
  await button(page, "Start speaking").click();
  await expect(page.locator(".danger")).toBeVisible();
  await page.waitForTimeout(900);
  await page.locator(".danger").click();
  await expect(page.locator('.checks [data-outcome="works"]')).toHaveCount(5);
  await evidence(page, "17-microphone-check");
  await page.evaluate(() => void (navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError"))));
  await button(page, "Start speaking").click();
  await expect(page.locator('.checks [data-outcome="fails"]')).toContainText("Microphone allowed");
  await expect(page.locator(".notice")).toContainText("The mic is blocked.");
});

for (const width of [320, 360, 412, 768]) {
  test(`every page fits a screen ${width} wide in three languages, and everything can be tapped`, async ({ page }) => {
    // Leaving the page before the sign-in is finished would stop it.
    await expect(page.getByRole("heading", { name: "Welcome to SakhiBiz" })).toBeVisible();
    await seed();
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/");
    await write(page, "Meena paid 300 for blouse");
    await button(page, "Confirm").click();
    await expect(page.locator(".saved")).toBeVisible();
    await write(page, "I spent 200 on thread. Zoya ordered a very long embroidered bridal lehenga for 99999.50 and gave 12345");
    await saveAll(page);
    const [payment] = await sql<{ id: string; customer: string }>("select id, customer_id as customer from public.turns where user_id = '11111111-1111-4111-8111-111111111111' and kind = 'payment' and status = 'confirmed' order by created_at desc limit 1");
    for (const language of ["ಕನ್ನಡ", "हिन्दी", "English"]) {
      for (const path of ["/", "/today", "/customers", `/customers/${payment!.customer}`, "/history", `/history/${payment!.id}`, "/reports?period=thisMonth", "/passport", "/settings", "/check"]) {
        await page.goto(path);
        if (path === "/") await button(page, language).click();
        await expect(button(page, language)).toHaveAttribute("aria-pressed", "true");
        await fits(page);
        // Links inside a line of text may be lower than a button. The file field is hidden behind its large label.
        const small = await page
          .locator("button:visible, .button:visible, nav a:visible, input:visible, select:visible, summary:visible")
          .evaluateAll((all) => all.filter((e) => !e.matches('[type="checkbox"], [type="radio"], [type="file"]') && e.getBoundingClientRect().height < 47.5).map((e) => e.textContent || e.id));
        expect(small, `${path} ${language}`).toEqual([]);
        // Every field has a name, and the page has one main heading at most.
        const nameless = await page.locator("input:visible, select:visible, textarea:visible, button:visible").evaluateAll((all) =>
          all.filter((e) => !(e.textContent?.trim() || e.getAttribute("aria-label") || (e as HTMLInputElement).labels?.length)).map((e) => e.outerHTML.slice(0, 80)));
        expect(nameless, `${path} ${language}`).toEqual([]);
      }
    }
  });
}
