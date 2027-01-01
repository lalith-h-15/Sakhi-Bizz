// The defects AUD-01, AUD-02 and AUD-07 of the audit of 29 December 2026, in a real browser.
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { sql } from "./database";
import { DATABASE_PORT } from "./ports.mjs";
import { button, clear, control, signIn } from "./helpers";
const ALICE = "11111111-1111-4111-8111-111111111111";
const OUT = process.env.EVIDENCE_DIR;
if (OUT) mkdirSync(OUT, { recursive: true });
const shot = async (page: Page, name: string) => OUT && page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true, style: ".top, .tabs, .save-bar { position: static !important }" });
const day = (ago: number) => new Date(Date.now() + 5.5 * 3_600_000 - ago * 86_400_000).toISOString().slice(0, 10);
const BLANK = { amountPaise: null, item: null, customerId: null, newCustomer: null, newKey: null, aliases: [], remember: null, orderId: null, forItem: null, restAsAdvance: false, dueOn: null, method: null, category: null };
const as = `select set_config('request.jwt.claims', '{"sub":"${ALICE}","role":"authenticated"}', false)`;
async function post(posts: object[]) {
  const items = posts.map((p) => ({ id: crypto.randomUUID(), said: "", inputKind: "typed", event: {}, picks: {}, forItem: null, post: { ...BLANK, on: day(0), ...p } }));
  const q = JSON.stringify(items).replaceAll("'", "''"); const ids = items.map((i) => `'${i.id}'`).join(",");
  const [r] = await (async (): Promise<{ r: { result: string; entries: { turnId: string; customerId: string; orderId: string }[] } }[]> => {
    const c = new pg.Client(`postgresql://postgres:postgres@localhost:${DATABASE_PORT}/postgres`); await c.connect();
    try { await c.query(as); const b = (await c.query(`select public.save_batch(null,null,'en','${q}'::jsonb) as b`)).rows[0].b; return (await c.query(`select public.confirm_batch('${b.id}', ${b.version}, array[${ids}]::uuid[]) as r`)).rows; } finally { await c.end(); }
  })();
  expect(r!.r.result).toBe("saved"); return r!.r.entries;
}
const profile = () => sql(`insert into public.profiles (user_id, owner_name, business_name, language, business_type, home_based, onboarding_completed_at) values ($1,'Saroja','Saroja Tailors','en','tailoring',true,now()) on conflict (user_id) do update set owner_name='Saroja', business_name='Saroja Tailors', onboarding_completed_at=now()`, [ALICE]);
test.beforeEach(async ({ page }) => { await control(page); await clear(); await profile(); await signIn(page); await expect(page.locator(".mic")).toBeVisible(); });

test("AUD-01 a passport without 'Money received' does not tell how much was received", async ({ page }) => {
  const [o] = await post([{ kind: "order", newCustomer: "Asha", newKey: "a", item: "Blouse", amountPaise: 800_000 }]);
  await post([{ kind: "payment", customerId: o!.customerId, orderId: o!.orderId, amountPaise: 654_300, method: "cash" }]);
  await page.goto("/passport"); await button(page, "Someone else").click();
  await page.getByLabel(/^I have looked at the figures/).check(); await shot(page, "X1-choose");
  await button(page, "Sign and make it").click(); await expect(page.locator(".qr")).toBeVisible();
  const address = (await page.getByRole("link", { name: "Open the check page" }).first().getAttribute("href"))!;
  await page.goto(address); await expect(page.locator(".verdict")).toContainText("Valid"); await shot(page, "X1-what-a-stranger-sees");
  await expect(page.locator("main")).toContainText("Not shown by the owner"); await expect(page.locator("main")).not.toContainText("6,543");
});
test("AUD-02 two payments to the same +91 number on two days are both shown before importing", async ({ page }) => {
  await page.goto("/statements/new");
  await page.locator('input[type="file"]').setInputFiles({ name: "test.csv", mimeType: "text/csv", buffer: Buffer.from(["Date,Narration,Ref No,Debit,Credit", `${day(9)},Received from 919876543210,,,500`, `${day(2)},Received from 919876543210,,,500`].join("\n")) });
  await expect(page.locator("main")).toContainText("500"); await page.waitForTimeout(400); await shot(page, "X2-both-payments");
  await expect(button(page, "Add 2 lines")).toBeVisible({ timeout: 3000 });
});
test("AUD-07 taking back a cancellation of a paid and finished order puts it back as it was", async ({ page }) => {
  const [o] = await post([{ kind: "order", newCustomer: "Asha", newKey: "a", item: "Blouse", amountPaise: 50_000 }]); const at = { customerId: o!.customerId, orderId: o!.orderId };
  await post([{ kind: "payment", ...at, amountPaise: 50_000 }]); await post([{ kind: "order_done", ...at }]);
  await page.goto(`/customers/${o!.customerId}`); await shot(page, "X3-before"); const before = await page.locator("main").innerText();
  const [c] = await post([{ kind: "order_cancel", ...at }]);
  const db = new pg.Client(`postgresql://postgres:postgres@localhost:${DATABASE_PORT}/postgres`); await db.connect(); await db.query(as);
  const e = (await db.query("select public.saved_entry($1) as e", [c!.turnId])).rows[0].e; const r = (await db.query("select public.reverse_turn($1,'mistake',$2,$3) as r", [c!.turnId, e.balanceBeforePaise, e.advanceBeforePaise])).rows[0].r; await db.end(); expect(r.result).toBe("reversed");
  await page.goto(`/customers/${o!.customerId}`); await shot(page, "X3-after");
  expect((await page.locator("main").innerText()).includes("owes")).toBe(before.includes("owes")); await expect(page.locator("main")).not.toContainText("Unused advances", { timeout: 1500 });
});
