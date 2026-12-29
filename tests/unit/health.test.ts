import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";
import { databaseState, forgetDatabaseStateForTest } from "@/lib/database-state";

const NAMES = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "DEMO_EMAIL", "SARVAM_API_KEY", "GEMINI_API_KEY"];
const answer = (status: number, body: unknown) => vi.fn(async () => Response.json(body, { status }));
const ask = async (path = "/api/health?full=1") => {
  const response = await GET(new Request(`http://localhost${path}`));
  return { status: response.status, body: await response.json() };
};

describe("GET /api/health", () => {
  beforeEach(() => {
    forgetDatabaseStateForTest();
    vi.unstubAllEnvs();
    for (const name of NAMES) vi.stubEnv(name, name === "SUPABASE_URL" ? "https://project.supabase.co" : "secret-value");
  });

  it("answers the hosting service without asking the database", async () => {
    const fetch = answer(500, {});
    vi.stubGlobal("fetch", fetch);
    expect(await ask("/api/health")).toEqual({ status: 200, body: { ok: true } });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("names the published commit, and never a key", async () => {
    vi.stubEnv("RENDER_GIT_COMMIT", "7cf4b26aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    vi.stubGlobal("fetch", answer(401, { code: "42501", message: "permission denied for table batches" }));
    const { body } = await ask();
    expect(body).toEqual({ ok: true, version: "7cf4b26", database: "ready", signedPassports: false });
    expect(JSON.stringify(body)).not.toContain("secret-value");
  });

  it.each([
    ["old", 404, { code: "PGRST205", message: "Could not find the table 'public.batches' in the schema cache" }],
    ["old", 404, { code: "42P01" }],
    ["unreachable", 401, { message: "Invalid API key" }],
    ["unreachable", 500, "oops"],
  ])("calls the database %s after %i %j, and stays healthy", async (state, status, body) => {
    vi.stubGlobal("fetch", answer(status, body));
    expect(await ask()).toEqual({ status: 200, body: { ok: true, version: "local", database: state, signedPassports: false } });
  });

  it("survives a database that does not answer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))));
    expect((await ask()).body.database).toBe("unreachable");
  });

  it("asks the database at most once a minute", async () => {
    const fetch = answer(401, { code: "42501" });
    vi.stubGlobal("fetch", fetch);
    await databaseState(1_000);
    await databaseState(60_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    await databaseState(61_001);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("answers 503 while a setting is missing", async () => {
    vi.stubEnv("SARVAM_API_KEY", "");
    expect(await ask()).toEqual({ status: 503, body: { ok: false, version: "local", database: "unreachable", signedPassports: false } });
  });
});
