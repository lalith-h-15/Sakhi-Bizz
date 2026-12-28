import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveSarvamBaseUrl, transcribe } from "@/lib/sarvam";

const input = { audio: new Blob(["x"], { type: "audio/webm" }), fileName: "recording.webm", language: "kn", apiKey: "k" } as const;

function stubFetch(reply: () => Promise<Response>) {
  const mock = vi.fn<typeof fetch>(reply);
  vi.stubGlobal("fetch", mock);
  return mock;
}

describe("transcribe", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

  it("sends the documented fields and returns the transcript", async () => {
    const mock = stubFetch(async () => Response.json({ request_id: "r", transcript: " ಲಕ್ಷ್ಮಿ 500 " }));
    expect(await transcribe(input)).toEqual({ ok: true, transcript: "ಲಕ್ಷ್ಮಿ 500" });
    const [url, init] = mock.mock.calls[0]!;
    expect(url).toBe("https://api.sarvam.ai/speech-to-text");
    expect(init!.headers).toEqual({ "api-subscription-key": "k" });
    const form = init!.body as FormData;
    expect([form.get("model"), form.get("mode"), form.get("language_code")]).toEqual(["saaras:v4", "codemix", "kn-IN"]);
    expect((form.get("file") as File).name).toBe("recording.webm");
  });

  it.each([
    [400, "bad_audio"],
    [401, "setup"],
    [413, "bad_audio"],
    [402, "no_credit"],
    [403, "setup"],
    [429, "busy"],
    [500, "unavailable"],
    [503, "unavailable"],
  ])("maps status %i to %s", async (status, error) => {
    stubFetch(async () => new Response("{}", { status }));
    expect(await transcribe(input)).toEqual({ ok: false, error });
  });

  it("names only the plain type, because the service refuses the codec part", async () => {
    const mock = stubFetch(async () => Response.json({ transcript: "hi" }));
    await transcribe({ ...input, audio: new Blob(["sound"], { type: "audio/webm;codecs=opus" }) });
    const file = (mock.mock.calls[0]![1]!.body as FormData).get("file") as File;
    expect([file.type, file.size]).toEqual(["audio/webm", 5]);
  });

  it("tries once more after a server fault, and only then", async () => {
    let calls = 0;
    const mock = stubFetch(async () => (++calls === 1 ? new Response("{}", { status: 503 }) : Response.json({ transcript: "hi" })));
    expect(await transcribe(input)).toEqual({ ok: true, transcript: "hi" });
    expect(mock).toHaveBeenCalledTimes(2);
    for (const status of [400, 402, 403, 429]) {
      const once = stubFetch(async () => new Response("{}", { status }));
      await transcribe(input);
      expect(once).toHaveBeenCalledTimes(1);
    }
  });

  it("reports silence instead of an empty transcript", async () => {
    stubFetch(async () => Response.json({ transcript: "  " }));
    expect(await transcribe(input)).toEqual({ ok: false, error: "no_speech" });
  });

  it("rejects an unexpected shape, bad JSON and a dropped connection", async () => {
    const unavailable = { ok: false, error: "unavailable" };
    stubFetch(async () => Response.json({ text: "hi" }));
    expect(await transcribe(input)).toEqual(unavailable);
    stubFetch(async () => new Response("<html>"));
    expect(await transcribe(input)).toEqual(unavailable);
    stubFetch(async () => Promise.reject(new TypeError("down")));
    expect(await transcribe(input)).toEqual(unavailable);
  });

  it("gives up when Sarvam does not answer in time", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort(new DOMException("late", "TimeoutError")));
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (_url, init) => {
      init!.signal!.throwIfAborted();
      return Response.json({ transcript: "too late" });
    }));
    expect(await transcribe(input)).toEqual({ ok: false, error: "unavailable" });
    expect(timeout).toHaveBeenCalledWith(20_000);
  });

  it("logs the error code but never the key or the message", async () => {
    stubFetch(async () => Response.json({ error: { code: "invalid_request_error", message: "Lakshmi 500" } }, { status: 400 }));
    await transcribe({ ...input, apiKey: "secret-key" });
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).toContain("invalid_request_error");
    expect(logged).not.toMatch(/Lakshmi|secret-key/);
  });

  it("refuses to call an arbitrary endpoint override without leaking the URL or key", async () => {
    const mock = stubFetch(async () => Response.json({ transcript: "should not run" }));
    expect(await transcribe({ ...input, apiKey: "secret-key", baseUrl: "https://evil.example.com" })).toEqual({
      ok: false,
      error: "setup",
    });
    expect(mock).not.toHaveBeenCalled();
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).not.toMatch(/evil\.example\.com|secret-key/);
  });
});

describe("resolveSarvamBaseUrl", () => {
  it("uses the official endpoint when unset or explicitly set", () => {
    expect(resolveSarvamBaseUrl(undefined, { nodeEnv: "production", vercelEnv: "production" })).toBe("https://api.sarvam.ai");
    expect(resolveSarvamBaseUrl("   ", { nodeEnv: "production", vercelEnv: "production" })).toBe("https://api.sarvam.ai");
    expect(resolveSarvamBaseUrl("https://api.sarvam.ai", { nodeEnv: "production", vercelEnv: "production" })).toBe("https://api.sarvam.ai");
  });

  it("rejects arbitrary external endpoints in every environment", () => {
    expect(resolveSarvamBaseUrl("https://evil.example.com", { nodeEnv: "test" })).toBeNull();
    expect(resolveSarvamBaseUrl("https://evil.example.com", { nodeEnv: "development" })).toBeNull();
    expect(resolveSarvamBaseUrl("https://evil.example.com", { nodeEnv: "production", e2eMode: "1" })).toBeNull();
  });

  it("rejects loopback overrides in production unless explicit non-Vercel E2E mode is set", () => {
    expect(resolveSarvamBaseUrl("http://localhost:4010", { nodeEnv: "production" })).toBeNull();
    expect(resolveSarvamBaseUrl("http://localhost:4010", { nodeEnv: "production", vercelEnv: "production", e2eMode: "1" })).toBeNull();
    expect(resolveSarvamBaseUrl("http://localhost:4010", { nodeEnv: "production", e2eMode: "1" })).toBe("http://localhost:4010");
    expect(resolveSarvamBaseUrl("http://127.0.0.1:4010", { nodeEnv: "test" })).toBe("http://127.0.0.1:4010");
  });

  it("rejects malformed URLs, paths, queries, hashes, and credentials", () => {
    for (const bad of [
      "not-a-url",
      "http://localhost:4010/extra",
      "http://localhost:4010?x=1",
      "http://localhost:4010#frag",
      "http://user:pass@localhost:4010",
    ]) {
      expect(resolveSarvamBaseUrl(bad, { nodeEnv: "test" })).toBeNull();
    }
  });
});
