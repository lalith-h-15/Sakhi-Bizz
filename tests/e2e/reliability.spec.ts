import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";
import { seed } from "./helpers";
import { APP, FAKE } from "./ports.mjs";

// Browser tests against stand-ins for Supabase and Sarvam. They are not real-device tests.


async function sentRecordings(page: Page): Promise<number> {
  return (await (await page.request.get(`${FAKE}/control?mode=ok`)).json()).calls.length;
}

/** Counts opened and still-open mic tracks. `holdMic` keeps the permission prompt pending. */
async function open(page: Page, { holdMic = false } = {}) {
  await page.addInitScript((hold) => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const tracks: MediaStreamTrack[] = [];
    let grant = () => {};
    const held = new Promise<void>((resolve) => (grant = resolve));
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (hold) await held;
      const stream = await real(constraints);
      tracks.push(...stream.getTracks());
      return stream;
    };
    Object.assign(window, {
      grantMic: () => grant(),
      openedTracks: () => tracks.length,
      liveTracks: () => tracks.filter((track) => track.readyState === "live").length,
    });
  }, holdMic);
  await signIn(page);
  // An open card survives a reload, so one left by an earlier test has to go first.
  await expect(page.locator(".mic")).toBeVisible();
  expect((await page.request.post("/api/conversation/cancel")).ok()).toBe(true);
  await page.goto("/");
  await page.getByRole("button", { name: "English" }).click();
}

const count = (page: Page, name: "openedTracks" | "liveTracks") =>
  page.evaluate((key) => (window as unknown as Record<string, () => number>)[key]!(), name);

test.beforeEach(async ({ page }) => {
  await seed();
  await sentRecordings(page);
});

test("a permission prompt left open can be cancelled, and a late yes does not record", async ({ page }) => {
  await open(page, { holdMic: true });
  await page.locator(".mic").click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".mic")).toHaveAttribute("data-phase", "idle");
  await expect(page.locator(".mic")).toBeEnabled();

  await page.evaluate(() => (window as unknown as { grantMic: () => void }).grantMic());
  await expect.poll(() => count(page, "openedTracks")).toBe(1);
  await expect.poll(() => count(page, "liveTracks")).toBe(0);
  await expect(page.locator(".mic")).toHaveAttribute("data-phase", "idle");
  expect(await sentRecordings(page)).toBe(0);
});

test("two taps in the same instant open the mic once, and it is released", async ({ page }) => {
  await open(page);
  await page.locator(".mic").evaluate((mic: HTMLButtonElement) => {
    mic.click();
    mic.click();
  });
  await expect(page.locator(".mic")).toHaveAttribute("data-phase", "listening");
  expect(await count(page, "openedTracks")).toBe(1);
  await page.waitForTimeout(900);
  await page.locator(".mic").click();
  await expect(page.locator(".transcript")).toBeVisible();
  expect(await count(page, "liveTracks")).toBe(0);
  expect(await sentRecordings(page)).toBe(1);
});

test("a recorder that will not start does not cut the next recording short", async ({ page }) => {
  await page.clock.install();
  await open(page);
  await page.evaluate(() => {
    const start = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function () {
      MediaRecorder.prototype.start = start;
      throw new DOMException("no", "NotSupportedError");
    };
  });
  await page.locator(".mic").click();
  await expect(page.locator(".notice")).toContainText("could not open the mic");
  expect(await count(page, "liveTracks")).toBe(0);

  await page.clock.runFor(20_000);
  await page.locator(".mic").click();
  await expect(page.locator(".mic")).toHaveAttribute("data-phase", "listening");
  await page.clock.runFor(12_000);
  await expect(page.locator(".mic")).toHaveAttribute("data-phase", "listening");
});

test("a recorder that never finishes does not leave the screen stuck", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    MediaRecorder.prototype.stop = () => {};
  });
  await page.locator(".mic").click();
  await expect(page.locator(".mic")).toHaveAttribute("data-phase", "listening");
  await page.locator(".mic").click();
  await expect(page.locator(".notice")).toContainText("Nothing was saved.");
  await expect(page.locator(".mic")).toHaveAttribute("data-phase", "idle");
  expect(await count(page, "liveTracks")).toBe(0);
});

test("a result is on screen without scrolling", async ({ page }) => {
  await open(page);
  await page.locator(".mic").click();
  await page.waitForTimeout(900);
  await page.locator(".mic").click();
  await expect(page.locator(".transcript")).toBeInViewport({ ratio: 1 });
});

test("the session cookie is hidden from scripts, and no key reaches the browser", async ({ page, context }) => {
  const bodies: Promise<string>[] = [];
  page.on("response", (response) => {
    if (response.url().startsWith(APP)) bodies.push(response.text().catch(() => ""));
  });
  await open(page);
  const cookies = (await context.cookies()).filter((cookie) => cookie.name.startsWith("sb-"));
  expect(cookies.length).toBeGreaterThan(0);
  for (const cookie of cookies) expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
  await page.reload();
  const text = (await Promise.all(bodies)).join("\n");
  expect(text.length).toBeGreaterThan(1000);
  for (const secret of ["secret-sarvam-key", "secret-gemini-key", "test-publishable-key", "demo@example.com"]) expect(text).not.toContain(secret);
});

test("a forged session is refused", async ({ request }) => {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const access_token = `${part({ alg: "ES256", typ: "JWT", kid: "test" })}.${part({ sub: "x", role: "authenticated", exp })}.${"A".repeat(86)}`;
  const session = part({ access_token, refresh_token: "x", token_type: "bearer", expires_at: exp, expires_in: 3600, user: { id: "x" } });
  const reply = await request.post("/api/transcribe", {
    headers: { cookie: `sb-localhost-auth-token=base64-${session}` },
    multipart: { language: "kn", audio: { name: "a.webm", mimeType: "audio/webm", buffer: Buffer.from("x") } },
  });
  expect(reply.status()).toBe(401);
});

test("the API refuses bad input without calling the speech service", async ({ page }) => {
  await open(page);
  const statuses = await page.evaluate(async () => {
    const send = async (type: string, bytes: number, language: string) => {
      const form = new FormData();
      form.append("audio", new Blob([new Uint8Array(bytes)], { type }), "x");
      form.append("language", language);
      return (await fetch("/api/transcribe", { method: "POST", body: form })).status;
    };
    return [
      await send("audio/webm", 100, "fr"),
      await send("text/html", 100, "kn"),
      await send("audio/webm", 0, "kn"),
      await send("audio/webm", 3 * 1024 * 1024 + 1, "kn"),
      await send("audio/webm", 4 * 1024 * 1024, "kn"),
      (await fetch("/api/transcribe", { method: "POST", body: "x" })).status,
    ];
  });
  expect(statuses).toEqual([400, 400, 400, 400, 413, 400]);
  expect(await sentRecordings(page)).toBe(0);
});

test("Chrome finds no problem that would stop it installing the app", async ({ page, context }) => {
  await open(page);
  const cdp = await context.newCDPSession(page);
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  // Playwright windows are always incognito, which is the only thing Chrome may object to.
  expect(installabilityErrors.filter((error) => error.errorId !== "in-incognito")).toEqual([]);
});

test("a browser that names no known audio format chooses one itself, and one without a recorder says so and releases the mic", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    MediaRecorder.isTypeSupported = () => false;
  });
  await page.locator(".mic").click();
  await page.waitForTimeout(900);
  await page.locator(".mic").click();
  await expect(page.locator(".transcript")).toBeVisible();
  expect(await sentRecordings(page)).toBe(1);

  await page.evaluate(() => {
    (window as unknown as { MediaRecorder: undefined }).MediaRecorder = undefined;
  });
  await page.locator(".mic").click();
  await expect(page.locator(".notice")).toContainText("could not open the mic");
  await expect(page.locator(".mic")).toHaveAttribute("data-phase", "idle");
  expect(await count(page, "liveTracks")).toBe(0);
  expect(await sentRecordings(page)).toBe(0);
});

test("rejects an oversized recording before uploading and releases the mic", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const origStop = MediaRecorder.prototype.stop;
    MediaRecorder.prototype.stop = function () {
      const big = new Blob([new Uint8Array(3 * 1024 * 1024 + 1)], { type: "audio/webm" });
      this.ondataavailable?.({ data: big } as BlobEvent);
      origStop.call(this);
    };
  });
  await page.locator(".mic").click();
  await expect(page.locator(".mic")).toHaveAttribute("data-phase", "listening");
  await page.waitForTimeout(800);
  await page.locator(".mic").click();
  await expect(page.locator(".notice")).toContainText("could not read that recording");
  await expect(page.locator(".mic")).toHaveAttribute("data-phase", "idle");
  expect(await count(page, "liveTracks")).toBe(0);
  expect(await sentRecordings(page)).toBe(0);
});

test("recovers immediately if recorder.stop throws synchronously and releases the mic", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    MediaRecorder.prototype.stop = () => {
      throw new DOMException("broken", "InvalidStateError");
    };
  });
  await page.locator(".mic").click();
  await expect(page.locator(".mic")).toHaveAttribute("data-phase", "listening");
  const started = Date.now();
  await page.locator(".mic").click();
  await expect(page.locator(".notice")).toContainText("The recording stopped by itself");
  expect(Date.now() - started).toBeLessThan(1500);
  await expect(page.locator(".mic")).toHaveAttribute("data-phase", "idle");
  expect(await count(page, "liveTracks")).toBe(0);
  expect(await sentRecordings(page)).toBe(0);
});
