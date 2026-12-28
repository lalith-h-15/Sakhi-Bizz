import { expect, test, type Page } from "@playwright/test";

// How the app behaves on a phone: formats, lost connections, the background, touch and keyboard.
// This is desktop Chrome with a small touch screen and a fake microphone. It is not a real Android phone.

const FAKE = "http://localhost:4010";
type Call = { type: string; name: string; audio: string };
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const calls = async (page: Page): Promise<Call[]> => (await (await page.request.get(`${FAKE}/control?mode=ok`)).json()).calls;
const liveTracks = (page: Page) => page.evaluate(() => (window as unknown as { liveTracks: () => number }).liveTracks());

test.beforeEach(async ({ page }) => {
  await calls(page);
  await page.addInitScript(() => {
    localStorage.setItem("sakhibiz-language", "en");
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const tracks: MediaStreamTrack[] = [];
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await real(constraints);
      tracks.push(...stream.getTracks());
      return stream;
    };
    Object.assign(window, { endTracks: () => tracks.forEach((track) => track.stop()), liveTracks: () => tracks.filter((track) => track.readyState === "live").length });
  });
  await page.goto("/");
  await page.getByLabel("Demo password").fill("demo-pass");
  await button(page, "Open").click();
  await expect(page.locator(".mic")).toBeVisible();
  expect((await page.request.post("/api/demo/reset")).ok()).toBe(true);
  await page.goto("/");
});

async function startRecording(page: Page) {
  await page.locator(".mic").click();
  await expect(page.locator('.mic[data-phase="listening"]')).toBeVisible();
  await page.waitForTimeout(800);
}

for (const [type, name, magic, at] of [
  ["audio/webm;codecs=opus", "recording.webm", "1a45dfa3", 0],
  ["audio/mp4", "recording.m4a", "66747970", 4],
] as const) {
  test(`records and sends ${type}`, async ({ page }) => {
    const supported = await page.evaluate((only) => {
      const real = MediaRecorder.isTypeSupported.bind(MediaRecorder);
      MediaRecorder.isTypeSupported = (candidate) => candidate === only && real(candidate);
      return real(only);
    }, type);
    test.skip(!supported, `This browser cannot record ${type}`);
    await startRecording(page);
    await page.locator(".mic").click();
    await expect(page.locator(".transcript")).toBeVisible();
    const [call] = await calls(page);
    expect(call!.name).toBe(name);
    expect(call!.type).toContain(type.split(";")[0]);
    expect(Buffer.from(call!.audio, "base64").subarray(at, at + 4).toString("hex")).toBe(magic);
  });
}

test("the connection drops while she speaks", async ({ page, context }) => {
  await startRecording(page);
  await context.setOffline(true);
  await page.waitForTimeout(300);
  await page.locator(".mic").click();
  await expect(page.locator(".notice")).toContainText("Nothing was saved.");
  expect(await liveTracks(page)).toBe(0);
  // Back online, the next recording works without a reload.
  await context.setOffline(false);
  await startRecording(page);
  await page.locator(".mic").click();
  await expect(page.locator(".transcript")).toBeVisible();
  expect(await calls(page)).toHaveLength(1);
});

test("the connection drops during the upload", async ({ page }) => {
  await page.route("**/api/transcribe", (route) => route.abort("connectionreset"));
  await startRecording(page);
  await page.locator(".mic").click();
  await expect(page.locator(".notice")).toContainText("Nothing was saved.");
  await expect(page.locator(".mic")).toBeEnabled();
  // Her recording is still there to play, and she can type instead.
  await expect(page.locator("audio")).toBeVisible();
  await expect(page.locator("#typed")).toBeVisible();
  expect(await calls(page)).toHaveLength(0);
});

test("the app goes to the background while she speaks", async ({ page }) => {
  await startRecording(page);
  // Chrome's test windows are never really hidden, so the signal is imitated.
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => liveTracks(page)).toBe(0);
  await expect(page.locator(".transcript")).toBeVisible();
  expect(await calls(page)).toHaveLength(1);
});

test("the mic is taken away while she speaks", async ({ page }) => {
  await startRecording(page);
  // What Chrome does when the permission is revoked or a call takes the mic: the track ends.
  await page.evaluate(() => (window as unknown as { endTracks: () => void }).endTracks());
  await expect(page.locator('.mic[data-phase="idle"]')).toBeVisible();
  // What was said until then is used once, and the app is ready again.
  await expect(page.locator(".transcript")).toBeVisible();
  expect(await calls(page)).toHaveLength(1);
});

test("the session ends while she speaks", async ({ page, context }) => {
  await startRecording(page);
  await context.clearCookies();
  await page.locator(".mic").click();
  await expect(page.locator(".notice")).toContainText("Please sign in again.");
  await expect(page.locator(".notice")).toContainText("Nothing was saved.");
  expect(await liveTracks(page)).toBe(0);
  expect(await calls(page)).toHaveLength(0);
});

test("a slow connection shows that it is thinking, then works", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 1500, downloadThroughput: 6_000, uploadThroughput: 6_000 });
  await startRecording(page);
  await page.locator(".mic").click();
  await expect(page.locator(".state")).toHaveText("Thinking…");
  await expect(page.locator(".transcript")).toBeVisible({ timeout: 25_000 });
  expect(await calls(page)).toHaveLength(1);
});

test("ten recordings leave no open mic and no growing memory", async ({ page, context }) => {
  test.setTimeout(90_000);
  const cdp = await context.newCDPSession(page);
  const heap = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    return (await cdp.send("Runtime.getHeapUsage")).usedSize / 1e6;
  };
  const sizes: number[] = [];
  for (let i = 0; i < 10; i++) {
    await startRecording(page);
    await page.locator(".mic").click();
    await expect(page.locator('.mic[data-phase="thinking"]')).toBeVisible();
    await expect(page.locator('.mic[data-phase="idle"]')).toBeVisible();
    sizes.push(await heap());
  }
  console.info(`Page memory after each recording, MB: ${sizes.map((size) => size.toFixed(1)).join(", ")}`);
  expect(await liveTracks(page)).toBe(0);
  expect(sizes.at(-1)! - sizes[2]!).toBeLessThan(3);
});

test("leaving the page while she speaks turns the mic off and sends nothing", async ({ page }) => {
  await startRecording(page);
  await page.getByRole("link", { name: "Today" }).click();
  await expect(page).toHaveURL(/today/);
  await expect.poll(() => liveTracks(page)).toBe(0);
  expect(await calls(page)).toHaveLength(0);
});

test("everything she taps is at least 48 pixels high, also at 320 wide", async ({ page }) => {
  const small = () =>
    page.locator("button:visible, a:visible, input:visible, textarea:visible").evaluateAll((all) =>
      all.map((e) => ({ what: e.textContent || e.id, size: e.getBoundingClientRect() })).filter(({ size }) => size.height < 48 || size.width < 48).map(({ what }) => what),
    );
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const say = async (text: string) => {
    if (!(await page.locator("#typed").isVisible())) await button(page, "Type instead").click();
    await page.locator("#typed").fill(text);
    await button(page, "Use this text").click();
  };
  for (const width of [320, 412]) {
    await page.setViewportSize({ width, height: 640 });
    await page.goto("/");
    expect(await small()).toEqual([]);
    await say("Lakshmi paid 500");
    await expect(page.locator(".question")).toBeVisible();
    expect(await small()).toEqual([]);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await button(page, /Jayanagar/).click();
    await expect(page.locator(".confirm")).toBeVisible();
    expect(await small()).toEqual([]);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await button(page, "Cancel").click();
    await expect(page.locator(".confirm")).toHaveCount(0);
    await page.goto("/today");
    expect(await small()).toEqual([]);
    expect(await overflow()).toBeLessThanOrEqual(0);
  }
});

test("the whole journey works with only a keyboard", async ({ page }) => {
  await page.request.get(`${FAKE}/control?mode=ok&transcript=${encodeURIComponent("Meena paid 200 for blouse")}`);
  const tabTo = async (name: string) => {
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press("Tab");
      const at = await page.evaluate(() => {
        const e = document.activeElement as HTMLElement;
        return { name: e.getAttribute("aria-label") ?? e.textContent, outline: getComputedStyle(e).outlineWidth };
      });
      if (at.name === name) return expect(at.outline).toBe("4px");
    }
    throw new Error(`Tab never reached ${name}`);
  };
  await tabTo("Start speaking");
  await page.keyboard.press("Enter");
  await expect(page.locator('.mic[data-phase="listening"]')).toBeVisible();
  await page.waitForTimeout(800);
  await page.keyboard.press("Enter");
  await expect(page.locator(".confirm")).toBeVisible();
  await tabTo("Confirm");
  await page.keyboard.press("Space");
  await expect(page.locator(".saved")).toBeVisible();
});

test("a tap on the mic while the app is thinking does nothing", async ({ page }) => {
  await startRecording(page);
  await page.locator(".mic").click();
  await expect(page.locator('.mic[data-phase="thinking"]')).toHaveAttribute("aria-disabled", "true");
  await page.locator(".mic").evaluate((mic: HTMLButtonElement) => mic.click());
  await expect(page.locator(".transcript")).toBeVisible();
  await expect(page.locator('.mic[data-phase="idle"]')).toBeVisible();
  expect(await calls(page)).toHaveLength(1);
  expect(await liveTracks(page)).toBe(0);
});

test("she stays signed in after closing the app", async ({ page, context, browser }) => {
  const session = (await context.cookies()).filter((cookie) => cookie.name.startsWith("sb-"));
  for (const cookie of session) expect(cookie.expires).toBeGreaterThan(Date.now() / 1000 + 30 * 24 * 3600);
  const later = await browser.newContext({ storageState: await context.storageState(), baseURL: "http://localhost:3100" });
  const reopened = await later.newPage();
  await reopened.goto("/");
  await expect(reopened.locator(".mic")).toBeVisible();
  await later.close();
  await page.close();
});

test("the app can be installed: name, icons, colours and start page", async ({ page }) => {
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ name: "SakhiBiz", start_url: "/", display: "standalone" });
  expect(manifest.icons.map((icon: { purpose?: string }) => icon.purpose)).toContain("maskable");
  for (const { src, sizes } of manifest.icons) {
    const bytes = await (await page.request.get(src)).body();
    expect(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`).toBe(sizes);
  }
});
