import { expect, test, type Page } from "@playwright/test";

const FAKE = "http://localhost:4010";
type Call = { key: string; language: string; type: string; audio: string };

async function control(page: Page, mode: "ok" | "down"): Promise<Call[]> {
  return (await (await page.request.get(`${FAKE}/control?mode=${mode}`)).json()).calls;
}

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Demo password").fill("demo-pass");
  await page.getByRole("button", { name: "Open" }).click();
  await expect(page.locator(".mic")).toBeVisible();
}

test.beforeEach(async ({ page }) => void (await control(page, "ok")));

test("refuses a wrong password and an unsigned request", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/sign-in/);
  await page.getByLabel("Demo password").fill("nope");
  await page.getByRole("button", { name: "Open" }).click();
  await expect(page.locator(".notice")).toContainText("did not work");
  // A demo user who was never confirmed must not look like a wrong password.
  await page.getByLabel("Demo password").fill("unconfirmed");
  await page.getByRole("button", { name: "Open" }).click();
  await expect(page.locator(".notice")).toContainText("not working right now");
  const reply = await request.post("/api/transcribe", { multipart: { language: "kn" } });
  expect(reply.status()).toBe(401);
  expect(await control(page, "ok")).toHaveLength(0);
});

test("records and transcribes in all three languages", async ({ page }) => {
  await signIn(page);
  for (const [name, code] of [["ಕನ್ನಡ", "kn-IN"], ["हिन्दी", "hi-IN"], ["English", "en-IN"]] as const) {
    await page.getByRole("button", { name }).click();
    await page.locator(".mic").click();
    await expect(page.locator(".mic")).toHaveAttribute("data-phase", "listening");
    await page.waitForTimeout(1500);
    await page.locator(".mic").click();
    await expect(page.locator(".mic")).toHaveAttribute("data-phase", "thinking");
    await expect(page.locator(".transcript")).toHaveText(`heard ${code}`);
    const calls = await control(page, "ok");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ key: "secret-sarvam-key", language: code });
    expect(calls[0]!.type).toContain("audio/webm");
    expect(Buffer.from(calls[0]!.audio, "base64").subarray(0, 4).toString("hex")).toBe("1a45dfa3");
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("a very fast double tap never sends a recording", async ({ page }) => {
  await signIn(page);
  await page.locator(".mic").dblclick();
  await page.waitForTimeout(300);
  if ((await page.locator(".mic").getAttribute("data-phase")) === "listening") await page.locator(".mic").click();
  await expect(page.locator(".mic")).toHaveAttribute("data-phase", "idle");
  expect(await control(page, "ok")).toHaveLength(0);
});

test("stops by itself before 30 seconds", async ({ page }) => {
  await signIn(page);
  await page.locator(".mic").click();
  await expect(page.locator(".transcript")).toBeVisible({ timeout: 35_000 });
  const [call] = await control(page, "ok");
  const seconds = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return (await new AudioContext().decodeAudioData(bytes.buffer)).duration;
  }, call!.audio);
  expect(seconds).toBeGreaterThan(28);
  expect(seconds).toBeLessThan(30);
});

test("says nothing was saved and offers typing when speech fails", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "English" }).click();
  await control(page, "down");
  await page.locator(".mic").click();
  await page.waitForTimeout(1200);
  await page.locator(".mic").click();
  await expect(page.locator(".notice")).toContainText("Nothing was saved.");
  await page.getByLabel("Type instead").fill("Lakshmi paid 500");
  await page.getByRole("button", { name: "Use this text" }).click();
  await expect(page.locator(".ask")).toContainText("Which Lakshmi?");
});

test("explains a blocked mic", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "English" }).click();
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError"));
  });
  await page.locator(".mic").click();
  await expect(page.locator(".notice")).toContainText("The mic is blocked");
});
