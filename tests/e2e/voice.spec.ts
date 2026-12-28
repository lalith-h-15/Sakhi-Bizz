import { expect, test, type Page } from "@playwright/test";
import { begin, button, control } from "./helpers";

test.use({ hasTouch: true });

/** A real finger: down, wait, maybe move, up. Playwright's own tap is always short. */
async function finger(page: Page, target: string) {
  const box = (await page.locator(target).boundingBox())!;
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const client = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel", points: { x: number; y: number }[]) => client.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  return {
    down: () => send("touchStart", [at]),
    move: (dy: number) => send("touchMove", [{ x: at.x, y: at.y + dy }]),
    up: () => send("touchEnd", []),
    interrupted: () => send("touchCancel", []),
  };
}
const phase = (page: Page, name: string) => expect(page.locator(".mic")).toHaveAttribute("data-phase", name);
const sent = async (page: Page) => (await control(page)).calls as { audio: string }[];

test.beforeEach(({ page }) => begin(page));

test("holding the microphone records while she speaks, and lifting the finger sends it", async ({ page }) => {
  await control(page, { transcript: "Fatima paid 500. Lakshmi paid 1000" });
  const touch = await finger(page, ".mic");
  await touch.down();
  await phase(page, "listening");
  await page.waitForTimeout(1500);
  await phase(page, "listening");
  await touch.up();
  await expect(page.locator(".event")).toHaveCount(2);
  const [clip, ...more] = await sent(page);
  expect(more).toHaveLength(0);
  const seconds = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return (await new AudioContext().decodeAudioData(bytes.buffer)).duration;
  }, clip!.audio);
  // From the first moment of the press until a little after it.
  expect(seconds).toBeGreaterThan(1.4);
  await phase(page, "idle");
});

test("a short tap keeps listening until the next tap", async ({ page }) => {
  await control(page, { transcript: "Fatima paid 500. Lakshmi paid 1000" });
  await page.locator(".mic").tap();
  await phase(page, "listening");
  await page.waitForTimeout(1200);
  await phase(page, "listening");
  await page.locator(".mic").tap();
  await expect(page.locator(".event")).toHaveCount(2);
  expect(await sent(page)).toHaveLength(1);
  await page.waitForTimeout(900);
  await phase(page, "idle");
});

test("a finger that only scrolls over the microphone records nothing", async ({ page }) => {
  const touch = await finger(page, ".mic");
  await touch.down();
  await touch.move(60);
  await touch.up();
  await phase(page, "idle");
  await page.waitForTimeout(500);
  await phase(page, "idle");
  await expect(page.locator(".notice")).toHaveCount(0);
  expect(await sent(page)).toHaveLength(0);
});

for (const end of ["up", "interrupted"] as const) {
  test(`touch ends during the permission question (${end}): it listens afterwards, until she taps`, async ({ page }) => {
    await page.evaluate(() => {
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (wish) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        return real(wish);
      };
    });
    const touch = await finger(page, ".mic");
    await touch.down();
    await page.waitForTimeout(end === "up" ? 700 : 200);
    await touch[end]();
    await phase(page, "listening");
    await page.waitForTimeout(900);
    await phase(page, "listening");
    await page.locator(".mic").tap();
    await expect(page.locator(".transcript")).toBeVisible();
  });
}

test("works with a keyboard", async ({ page }) => {
  await page.locator(".mic").focus();
  await page.keyboard.press("Enter");
  await phase(page, "listening");
  await page.waitForTimeout(800);
  await page.keyboard.press("Enter");
  await expect(page.locator(".transcript")).toBeVisible();
  expect(await sent(page)).toHaveLength(1);
});

test("waits for a sleeping server instead of losing the recording", async ({ page }) => {
  await control(page, { transcript: "Fatima paid 500. Lakshmi paid 1000" });
  let asked = 0;
  await page.route("**/api/transcribe", (route) => (++asked <= 2 ? route.fulfill({ status: 502, contentType: "text/html", body: "<html>Bad gateway</html>" }) : route.continue()));
  await page.locator(".mic").tap();
  await page.waitForTimeout(900);
  await page.locator(".mic").tap();
  await expect(page.locator(".event")).toHaveCount(2, { timeout: 15_000 });
  expect(asked).toBe(3);
  expect(await sent(page)).toHaveLength(1);
});

test("wakes the server as soon as she starts to speak", async ({ page }) => {
  const woken = page.waitForRequest("**/api/health");
  await page.locator(".mic").tap();
  await woken;
});

test("says so when the microphone gives no sound at all, and sends nothing", async ({ page }) => {
  const mute = () =>
    page.evaluate(() => {
      // A real recording without any sound in it, as when Android's microphone switch is off.
      navigator.mediaDevices.getUserMedia = async () => {
        const context = new AudioContext();
        const [tone, volume, out] = [context.createOscillator(), context.createGain(), context.createMediaStreamDestination()];
        volume.gain.value = 0;
        tone.connect(volume).connect(out);
        tone.start();
        await context.resume();
        return out.stream;
      };
    });
  await mute();
  await page.locator(".mic").tap();
  await page.waitForTimeout(1000);
  await page.locator(".mic").tap();
  await expect(page.locator(".notice")).toContainText("recorded no sound");
  await expect(page.locator(".notice")).toContainText("Nothing was saved.");
  expect(await sent(page)).toHaveLength(0);
  await page.getByRole("link", { name: "Check my microphone" }).click();
  await mute();
  await button(page, /^Start/).tap();
  await page.waitForTimeout(1000);
  await button(page, /^Stop/).tap();
  await expect(page.locator('.checks [data-outcome="fails"]')).toHaveCount(1);
  await expect(page.locator(".notice")).toContainText("recorded no sound");
});
