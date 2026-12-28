import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_BYTES } from "@/lib/audio";

const { currentUserId, transcribe } = vi.hoisted(() => ({
  currentUserId: vi.fn<() => Promise<string | null>>(),
  transcribe: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ currentUserId }));
vi.mock("@/lib/sarvam", () => ({ transcribe }));
vi.mock("@/lib/env", () => ({ env: () => "test-sarvam-key" }));

import { POST } from "@/app/api/transcribe/route";

function chunkedRequest(chunks: Uint8Array[], contentType: string): Request {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  return new Request("http://localhost:3100/api/transcribe", {
    method: "POST",
    headers: { "content-type": contentType },
    body: stream,
    duplex: "half",
  } as RequestInit);
}

describe("POST /api/transcribe", () => {
  beforeEach(() => {
    currentUserId.mockReset();
    transcribe.mockReset();
    currentUserId.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 401", async () => {
    currentUserId.mockResolvedValue(null);
    const form = new FormData();
    form.append("language", "kn");
    form.append("audio", new Blob(["x"], { type: "audio/webm" }), "recording.webm");
    const response = await POST(new Request("http://localhost:3100/api/transcribe", { method: "POST", body: form }));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "signed_out" });
    expect(transcribe).not.toHaveBeenCalled();
  });

  it("rejects oversized chunked uploads without a Content-Length header", async () => {
    const oversized = new Uint8Array(MAX_BYTES + 20_000);
    const request = chunkedRequest([oversized.subarray(0, 1_500_000), oversized.subarray(1_500_000)], "multipart/form-data; boundary=test");
    expect(request.headers.get("content-length")).toBeNull();
    const response = await POST(request);
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "bad_audio" });
    expect(transcribe).not.toHaveBeenCalled();
  });

  it("rejects invalid Content-Length header with 413", async () => {
    const request = new Request("http://localhost:3100/api/transcribe", {
      method: "POST",
      headers: { "content-length": String(MAX_BYTES + 50_000), "content-type": "multipart/form-data; boundary=test" },
      body: "x",
    });
    const response = await POST(request);
    expect(response.status).toBe(413);
    expect(transcribe).not.toHaveBeenCalled();
  });

  it("accepts what phones record, passes on the language and a matching file name, and saves nothing", async () => {
    transcribe.mockResolvedValue({ ok: true, transcript: "ok" });
    for (const [language, type, fileName] of [
      ["kn", "audio/webm;codecs=opus", "recording.webm"],
      ["hi", "audio/mp4", "recording.m4a"],
      ["en", "audio/ogg;codecs=opus", "recording.ogg"],
    ] as const) {
      const form = new FormData();
      form.append("language", language);
      form.append("audio", new Blob(["sound"], { type }), "anything");
      const response = await POST(new Request("http://localhost:3100/api/transcribe", { method: "POST", body: form }));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ transcript: "ok" });
      expect(transcribe).toHaveBeenLastCalledWith(expect.objectContaining({ language, fileName }));
    }
  });

  it("takes the WAV that the phone makes when the first format was refused", async () => {
    transcribe.mockResolvedValue({ ok: true, transcript: "hi" });
    const form = new FormData();
    form.append("language", "kn");
    form.append("audio", new Blob(["sound"], { type: "audio/wav" }), "a.wav");
    expect((await POST(new Request("http://localhost:3100/api/transcribe", { method: "POST", body: form }))).status).toBe(200);
    expect(transcribe).toHaveBeenCalledWith(expect.objectContaining({ fileName: "recording.wav" }));
  });

  it("rejects unsupported language, unsupported MIME type, and oversized File payloads", async () => {
    for (const [language, type, bytes] of [
      ["fr", "audio/webm", 100],
      ["kn", "text/html", 100],
      ["kn", "audio/webm", 0],
      ["kn", "audio/webm", MAX_BYTES + 1],
    ] as const) {
      const form = new FormData();
      form.append("language", language);
      form.append("audio", new Blob([new Uint8Array(bytes)], { type }), "recording");
      const response = await POST(new Request("http://localhost:3100/api/transcribe", { method: "POST", body: form }));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "bad_audio" });
    }
    expect(transcribe).not.toHaveBeenCalled();
  });
});
