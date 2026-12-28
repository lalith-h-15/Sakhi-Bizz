// Sends your own recordings to the real Sarvam service. See recordings/README.md.
// It needs SARVAM_API_KEY in .env.local, never prints it, and does not touch the database.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { extname } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { recordingFileName } from "@/lib/audio";
import { isLanguage } from "@/lib/languages";
import { transcribe } from "@/lib/sarvam";

const FOLDER = new URL("./recordings/", import.meta.url);
const TYPE: Record<string, string> = { ".webm": "audio/webm", ".m4a": "audio/mp4", ".mp4": "audio/mp4", ".ogg": "audio/ogg", ".wav": "audio/wav" };
const MOST = 20;

let apiKey = "";
const files = readdirSync(FOLDER).filter((name) => extname(name) in TYPE).toSorted();

beforeAll(() => {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  apiKey = process.env.SARVAM_API_KEY?.trim() ?? "";
  if (!apiKey) throw new Error("BLOCKED: SARVAM_API_KEY is missing from .env.local. Nothing was sent.");
});

it("has recordings to send", () => {
  if (files.length === 0) throw new Error("NOT TESTED: there are no recordings in tests/live/recordings. Nothing was sent.");
  if (files.length > MOST) throw new Error(`Too many recordings. At most ${MOST}, to protect your Sarvam credit.`);
});

for (const file of files.length > MOST ? [] : files) {
  it(file, async () => {
    const language = file.slice(0, 2);
    if (!isLanguage(language)) throw new Error("The name must start with kn, hi or en.");
    const type = TYPE[extname(file)]!;
    const started = performance.now();
    const result = await transcribe({
      audio: new Blob([readFileSync(new URL(file, FOLDER))], { type }),
      fileName: recordingFileName(type) ?? "recording.wav",
      language,
      apiKey,
    });
    const ms = Math.round(performance.now() - started);
    if (!result.ok) throw new Error(`Sarvam gave no transcript (${result.error}) after ${ms} ms`);
    console.info(`${file} (${ms} ms): ${result.transcript}`);

    const notes = new URL(file.replace(/\.\w+$/, ".txt"), FOLDER);
    if (!existsSync(notes)) return console.info("  No .txt file, so nobody has said what is right. NOT TESTED for accuracy.");
    const words = readFileSync(notes, "utf8").split(/[\n,]/).map((word) => word.trim().toLowerCase()).filter(Boolean);
    for (const word of words) expect(result.transcript.toLowerCase()).toContain(word);
  });
}
