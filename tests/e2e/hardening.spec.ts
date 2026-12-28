import { expect, test } from "@playwright/test";

test("serves baseline Content-Security-Policy header without blocking sign-in or app", async ({ page }) => {
  const cspErrors: string[] = [];
  page.on("pageerror", (err) => cspErrors.push(err.message));

  await page.addInitScript(() => localStorage.setItem("sakhibiz-language", "en"));
  const signInResponse = await page.goto("/sign-in");
  const csp = signInResponse?.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("media-src 'self' blob:");

  await page.getByLabel("Password").fill("demo-pass");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator(".mic")).toBeVisible();
  expect(cspErrors).toEqual([]);
});
