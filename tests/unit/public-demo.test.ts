// The public sample: off by default, only for a named demo account, and able to read only.
import { beforeEach, describe, expect, it, vi } from "vitest";

const supabase = vi.hoisted(() => ({ signInWithPassword: vi.fn(), rpc: vi.fn() }));
const own = vi.hoisted(() => ({ user: null as string | null, cookie: false, rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { signInWithPassword: supabase.signInWithPassword }, rpc: supabase.rpc }) }));
vi.mock("@/lib/supabase/server", () => ({ currentUserId: async () => own.user, supabaseServer: async () => ({ rpc: own.rpc }) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ has: () => own.cookie }) }));

import { z } from "zod";
import { call } from "@/lib/ledger";
import { forgetSampleForTest, isVisitor, sampleClient } from "@/lib/public-demo";

const env = { SUPABASE_URL: "http://x", SUPABASE_PUBLISHABLE_KEY: "k", DEMO_EMAIL: "demo@example.com", DEMO_PASSWORD: "demo-pass" };
const ok = { data: { session: { expires_in: 3600 } }, error: null };

beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  vi.spyOn(console, "error").mockImplementation(() => {});
  own.user = null;
  own.cookie = false;
  forgetSampleForTest();
  supabase.signInWithPassword.mockResolvedValue(ok);
  supabase.rpc.mockResolvedValue({ data: { canClear: true }, error: null });
});

describe("who is a visitor", () => {
  it("nobody, while DEMO_PASSWORD is not set", async () => {
    vi.stubEnv("DEMO_PASSWORD", "");
    expect(await isVisitor()).toBe(false);
  });
  it("someone who is not signed in, but not a phone on which somebody had signed in", async () => {
    expect(await isVisitor()).toBe(true);
    own.cookie = true;
    expect(await isVisitor()).toBe(false);
    own.cookie = false;
    own.user = "u1";
    expect(await isVisitor()).toBe(false);
  });
});

it("never shows an account that the database does not list as a demo account", async () => {
  supabase.rpc.mockResolvedValue({ data: { canClear: false }, error: null });
  expect(await sampleClient()).toBeNull();
  // The failure is kept for a while, so a wrong setting does not hammer the sign-in service.
  expect(await sampleClient()).toBeNull();
  expect(supabase.signInWithPassword).toHaveBeenCalledTimes(1);
});

it("a visitor can read, and cannot run anything that writes", async () => {
  await call(z.unknown(), "today_summary");
  expect(supabase.rpc).toHaveBeenCalledWith("today_summary", undefined);
  for (const name of ["save_business", "save_batch", "confirm_batch", "reset_demo", "reset_and_seed_demo", "reverse_turn", "store_passport", "import_statement", "decide_row", "issue_receipt", "create_share", "save_catalogue_item", "record_turn"]) {
    await expect(call(z.unknown(), name)).rejects.toMatchObject({ code: "42501" });
    expect(supabase.rpc).not.toHaveBeenCalledWith(name, undefined);
  }
  expect(own.rpc).not.toHaveBeenCalled();
});
