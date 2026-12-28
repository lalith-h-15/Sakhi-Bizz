import { describe, expect, it } from "vitest";
import { SPEECH_ERRORS } from "@/lib/speech-errors";
import { STRINGS } from "@/lib/strings";
import { WORD_TABLE } from "@/lib/words";

const holes = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(([hole]) => hole).toSorted();
// Words that are the same in all three languages.
const SAME = new Set(["method_upi"]);

describe("texts in three languages", () => {
  it.each(Object.entries(WORD_TABLE))("%s", (key, [en, hi, kn]) => {
    expect([holes(hi), holes(kn)]).toEqual([holes(en), holes(en)]);
    if (SAME.has(key)) return;
    expect(en).toMatch(/[A-Za-z]/);
    expect(hi).toMatch(/[\u0900-\u097f]/);
    expect(kn).toMatch(/[\u0c80-\u0cff]/);
    // No text of one language slipped into another column.
    expect(en + hi).not.toMatch(/[\u0c80-\u0cff]/);
    expect(en + kn).not.toMatch(/[\u0900-\u0963\u0966-\u097f]/);
  });

  it("explains every recording problem in her language", () => {
    for (const error of SPEECH_ERRORS) {
      expect(STRINGS.hi.errors[error]).toMatch(/[\u0900-\u097f]/);
      expect(STRINGS.kn.errors[error]).toMatch(/[\u0c80-\u0cff]/);
    }
  });
});
