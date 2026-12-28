// The new addresses of the server: who may call them, what they refuse and what they pass on.
import { beforeEach, expect, it, vi } from "vitest";

const book = vi.hoisted(() => ({
  batchContext: vi.fn(), saveBatch: vi.fn(), confirmBatch: vi.fn(), entryHistory: vi.fn(), entryDetail: vi.fn(), businessReport: vi.fn(), passport: vi.fn(),
  customerList: vi.fn(), customerDetail: vi.fn(), updateCustomer: vi.fn(), myProfile: vi.fn(), saveProfile: vi.fn(), issueReceipt: vi.fn(), addDocument: vi.fn(), documentFile: vi.fn(),
}));
const { currentUserId } = vi.hoisted(() => ({ currentUserId: vi.fn<() => Promise<string | null>>() }));
vi.mock("@/lib/book", () => book);
vi.mock("@/lib/supabase/server", () => ({ currentUserId }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "en" }) }) }));

import { POST as batch } from "@/app/api/batch/route";
import { POST as customer } from "@/app/api/customers/[id]/route";
import { GET as document } from "@/app/api/documents/[id]/route";
import { POST as addDocument } from "@/app/api/entries/[id]/document/route";
import { POST as profile } from "@/app/api/profile/route";
import { POST as receipt } from "@/app/api/receipts/[id]/route";
import { GET as download } from "@/app/api/reports/download/route";
import { indiaToday } from "@/lib/dates";
import { MAX_DOCUMENT_BYTES } from "@/lib/document-type";

const ID = "33333333-3333-4333-8333-333333333333";
const OTHER = "44444444-4444-4444-8444-444444444444";
const params = (id = ID) => ({ params: Promise.resolve({ id }) });
const post = (body: unknown) => new Request("http://localhost/x", { method: "POST", body: typeof body === "string" || body instanceof Uint8Array ? (body as string) : JSON.stringify(body) });
const get = (query: string) => new Request(`http://localhost/api/reports/download?${query}`);
const event = { type: "expense", name: null, item: "thread", amountPaise: 20_000, on: null, dueOn: null, category: "materials", method: null };
const add = { action: "add", language: "en", batch: null, event, advancePaise: null, customerId: null };

let user = 0;
beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  // Another user each time, so that the limit per minute does not run into the next test.
  currentUserId.mockResolvedValue(`user-${user++}`);
  book.batchContext.mockResolvedValue({ today: indiaToday(), customers: [], orders: [], recent: [], batch: null });
  book.saveBatch.mockResolvedValue({ result: "saved", id: ID, version: 1 });
});
const untouched = () => {
  for (const [name, call] of Object.entries(book)) if (name !== "batchContext") expect(call, name).not.toHaveBeenCalled();
};

it("asks a signed-out visitor to sign in, everywhere, before anything is read", async () => {
  currentUserId.mockResolvedValue(null);
  const replies = await Promise.all([
    batch(post(add)), customer(post({ name: "Meena", note: "" }), params()), document(new Request("http://localhost/x"), params()), addDocument(post("x"), params()),
    profile(post({})), receipt(post(""), params()), download(get("file=report")),
  ]);
  expect(replies.map(({ status }) => status)).toEqual(replies.map(() => 401));
  untouched();
  expect(book.batchContext).not.toHaveBeenCalled();
});

it.each([
  ["broken JSON", "{", 400],
  ["an unknown action", { ...add, action: "save" }, 400],
  ["an extra field", { ...add, userId: "someone" }, 400],
  ["parts of a paisa", { ...add, event: { ...event, amountPaise: 0.5 } }, 400],
  ["a negative amount", { ...add, event: { ...event, amountPaise: -5 } }, 400],
  ["too much money", { ...add, event: { ...event, amountPaise: 10 ** 12 } }, 400],
  ["a day that does not exist", { ...add, event: { ...event, on: "2026-02-30" } }, 400],
  ["a day that has not come", { ...add, event: { ...event, on: "2999-01-01" } }, 400],
  ["a kind that does not exist", { ...add, event: { ...event, type: "gift" } }, 400],
  ["confirming nothing", { action: "confirm", language: "en", batch: { id: ID, version: 1 }, ids: [] }, 400],
  ["too many events", { action: "confirm", language: "en", batch: { id: ID, version: 1 }, ids: Array(41).fill(ID) }, 400],
  ["too much text", "x".repeat(8_001), 413],
])("the review list refuses %s", async (_name, body, status) => {
  expect((await batch(post(body))).status).toBe(status);
  untouched();
});

it("puts a filled-in form on the list and saves nothing in her book", async () => {
  const response = await batch(post(add));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ state: "batch", batch: { id: ID, version: 1, items: [{ question: null }] } });
  expect(book.saveBatch).toHaveBeenCalledOnce();
  expect(book.confirmBatch).not.toHaveBeenCalled();
});

it("does not work on a list that is no longer the newest", async () => {
  const response = await batch(post({ ...add, batch: { id: ID, version: 3 } }));
  expect(response.status).toBe(409);
  untouched();
});

it("takes phone numbers out of names that are kept", async () => {
  book.updateCustomer.mockResolvedValue({ result: "saved" });
  await customer(post({ name: "Meena", note: "98765 43210" }), params());
  expect(JSON.stringify(book.updateCustomer.mock.calls)).not.toContain("98765");
  expect((await customer(post({ name: "  ", note: "" }), params())).status).toBe(400);
  expect((await customer(post({ name: "Meena", note: "" }), params("1 or 1=1"))).status).toBe(400);
  book.updateCustomer.mockResolvedValue({ result: "not_found" });
  expect((await customer(post({ name: "Meena", note: "" }), params())).status).toBe(404);
});

it("looks at the file itself, not at its name, and refuses one that is too large", async () => {
  book.addDocument.mockResolvedValue({ result: "added" });
  expect((await addDocument(post(new TextEncoder().encode("<html><script>")), params())).status).toBe(400);
  expect((await addDocument(post(new Uint8Array(MAX_DOCUMENT_BYTES + 1)), params())).status).toBe(413);
  expect(book.addDocument).not.toHaveBeenCalled();
  expect((await addDocument(post(new TextEncoder().encode("%PDF-1.7 bill")), params())).status).toBe(200);
  expect(book.addDocument).toHaveBeenCalledExactlyOnceWith(ID, "application/pdf", expect.any(String));
});

it("gives a document only as a download, and none that is not hers", async () => {
  book.documentFile.mockResolvedValueOnce({ type: "image/jpeg", base64: "AAAA" }).mockResolvedValueOnce(null);
  expect((await document(new Request("http://localhost/x"), params())).headers.get("content-disposition")).toContain("attachment");
  expect((await document(new Request("http://localhost/x"), params(OTHER))).status).toBe(404);
  expect((await document(new Request("http://localhost/x"), params("../x"))).status).toBe(404);
});

it.each([["not_found", 404], ["reversed", 409]])("makes no receipt when the entry is %s", async (result, status) => {
  book.issueReceipt.mockResolvedValue({ result });
  expect((await receipt(post(""), params())).status).toBe(status);
});

it("refuses files that do not exist, impossible dates and customers of others", async () => {
  expect((await download(get("file=everything"))).status).toBe(400);
  expect((await download(get("file=report&from=2030-01-01&to=2020-01-01"))).status).toBe(400);
  book.customerDetail.mockResolvedValue(null);
  expect((await download(get(`file=customer&customer=${OTHER}`))).status).toBe(404);
  expect((await download(get("file=customer"))).status).toBe(404);
  expect(book.entryHistory).not.toHaveBeenCalled();
});

it("limits how many files one person makes in a minute", async () => {
  currentUserId.mockResolvedValue("user-busy");
  const replies = [];
  for (let i = 0; i < 21; i++) replies.push((await download(get("file=nothing"))).status);
  expect(replies.at(-2)).toBe(400);
  expect(replies.at(-1)).toBe(429);
});

it("says and logs nothing about her records when something breaks", async () => {
  book.businessReport.mockRejectedValue(new Error("Lakshmi 500"));
  const response = await download(get("file=report"));
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("Lakshmi");
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("Lakshmi");
});
