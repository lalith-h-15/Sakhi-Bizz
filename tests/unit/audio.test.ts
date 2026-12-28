import { describe, expect, it } from "vitest";
import { RECORDING_TYPES, recordingFileName } from "@/lib/audio";

describe("recordingFileName", () => {
  it("accepts every type the recorder can choose", () => {
    for (const type of RECORDING_TYPES) expect(recordingFileName(type)).toMatch(/^recording\.(webm|m4a|ogg)$/);
  });
  it("refuses other files", () => {
    for (const type of ["", "text/html", "video/webm", "image/png"]) expect(recordingFileName(type)).toBeNull();
  });
});
