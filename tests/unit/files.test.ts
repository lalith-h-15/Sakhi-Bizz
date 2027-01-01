import { describe, expect, it, vi } from "vitest";
import { documentType } from "@/lib/document-type";
import { csv, plainRupees } from "@/lib/files/csv";
import { splitScripts } from "@/lib/files/pdf";
import { encodeWav } from "@/lib/wav";

vi.mock("@/lib/ledger", async (original) => original());
import { entriesCsv, passportPdf, receiptPdf, reportCsv, reportPdf } from "@/lib/files/make";
import type { Passport, Profile, Receipt, Report } from "@/lib/book";
import type { Entry } from "@/lib/turn-types";

const report: Report = {
  from: "2026-12-01", to: "2026-12-28", receivedPaise: 180_050, paymentCount: 3, fullCount: 1, partialCount: 1, advanceCount: 1, refundPaise: 10_000, refundCount: 1,
  incomePaise: 0, incomeCount: 0, expensePaise: 200_000, expenseCount: 1, expenses: [{ category: "materials", paise: 200_000, count: 1 }],
  orderCount: 1, orderValuePaise: 80_000, doneCount: 0, cancelledCount: 0, reversedCount: 0, reversedPaise: 0, duePaise: 50_000, entryCount: 6,
  customers: [{ id: "c", name: "Secret Lakshmi", note: null, orderedPaise: 80_000, receivedPaise: 180_050, refundPaise: 10_000, duePaise: 50_000 }],
  days: [{ day: "2026-12-28", receivedPaise: 180_050, expensePaise: 200_000, refundPaise: 10_000, incomePaise: 0, orderValuePaise: 80_000 }],
};
const profile: Profile = { ownerName: "ಸರೋಜಾ", businessName: "Saroja Tailors", language: "kn", canClear: false, hasEntries: true, businessType: "tailoring", homeBased: true, entryPreference: "voice", practice: false, onboardingCompleted: true };
const entry: Entry = {
  turnId: "t", kind: "payment", savedAt: "2026-12-28T05:00:00Z", on: "2026-12-27", seq: 4, customerId: "c", customerName: "=HYPERLINK(\"x\")", customerNote: null, orderId: "o", item: "blouse",
  amountPaise: 30_050, orderPaise: 30_050, beforePaise: null, method: "upi", category: null, balanceBeforePaise: 50_000, balanceAfterPaise: 80_050, advanceBeforePaise: 0, advanceAfterPaise: 0,
  advanceInUse: false, blocked: null, evidence: [], receipt: "SB-ABCDEF-0001", reversed: null,
};
const isPdf = (file: Buffer) => file.subarray(0, 5).toString() === "%PDF-" && file.subarray(-1024).includes("%%EOF");
/** Text in a PDF is glyph numbers. Names in the plain part would still show. */
const pages = (file: Buffer) => [...file.toString("latin1").matchAll(/\/Type \/Page\b/g)].length;

describe("files", () => {
  it.each(["kn", "hi", "en"] as const)("makes every PDF in %s", async (language) => {
    const receipt: Receipt = { result: "issued", number: "SB-ABCDEF-0001", issuedAt: "2026-12-28T05:00:00Z", entry: { ...entry, customerName: "ಮೀನಾ" }, profile };
    const passport: Passport = { report, firstOn: "2026-12-01", activeDays: 3, activeMonths: 1, customerCount: 1, returningCount: 0, evidence: { self_reported: 6, document_supported: 0, reconciled: 0, shg_attested: 0 },
      receivedSupport: { self_reported: 180_050, document_supported: 0, reconciled: 0, shg_attested: 0 }, reviews: { attested: 0, clarify: 0, disputed: 0, personal: 0 }, undecided: { count: 0, amountPaise: 0 } };
    for (const file of [await reportPdf(report, profile, language), await receiptPdf(receipt, language), await passportPdf(passport, profile, language)]) {
      expect(isPdf(file)).toBe(true);
      expect(file.length).toBeLessThan(400_000);
    }
  });

  it("goes on to a new page when a report is long", async () => {
    const many = { ...report, customers: Array.from({ length: 120 }, (_, n) => ({ ...report.customers[0]!, id: String(n), name: `ಗ್ರಾಹಕ ${n}` })) };
    expect(pages(await reportPdf(many, profile, "kn"))).toBeGreaterThan(3);
  });

  it("splits a text by the font that has its letters", () => {
    expect(splitScripts("ಮೀನಾ ₹500 दिया")).toEqual([
      { script: "Kannada", text: "ಮೀನಾ" }, { script: "", text: " " }, { script: "Kannada", text: "₹" }, { script: "", text: "500 " }, { script: "Devanagari", text: "दिया" }]);
  });

  it("writes exact amounts and never a formula into a spreadsheet", () => {
    expect([plainRupees(30_050), plainRupees(5), plainRupees(100_000_000_1)]).toEqual([300.5, 0.05, 10_000_000.01]);
    const text = entriesCsv([entry], false, "en");
    expect(text.startsWith("\uFEFF")).toBe(true);
    expect(text).toContain(`"2026-12-27","Money received","'=HYPERLINK(""x"")","blouse",300.5,"UPI","Counted","Self-reported","SB-ABCDEF-0001"`);
    expect(csv([["a\"b", "+1", -5, null]])).toBe(`\uFEFF"a""b","'+1",-5,\r\n`);
    expect(csv([[" =1+1", "\n=1+1", "\r\n+cmd"]]) ).toBe(`\uFEFF"' =1+1","'\n=1+1","'\r\n+cmd"\r\n`);
    expect(reportCsv(report, "en")).toContain(`"Money in minus money out",-299.5`);
  });

  it("knows a photo or PDF by its content, not by its name", () => {
    expect(documentType(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(documentType(new TextEncoder().encode("%PDF-1.7"))).toBe("application/pdf");
    expect(documentType(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(documentType(new Uint8Array())).toBeNull();
  });

  it("makes a WAV file that says what is in it", async () => {
    const bytes = Buffer.from(await encodeWav(Float32Array.of(0, 1, -1, 2), 16_000).arrayBuffer());
    expect(bytes.length).toBe(44 + 8);
    expect([bytes.toString("latin1", 0, 4), bytes.toString("latin1", 8, 12), bytes.readUInt32LE(24), bytes.readUInt16LE(22), bytes.readUInt32LE(40)]).toEqual(["RIFF", "WAVE", 16_000, 1, 8]);
    // Louder than possible is cut, not turned around.
    expect([bytes.readInt16LE(46), bytes.readInt16LE(48), bytes.readInt16LE(50)]).toEqual([32_767, expect.any(Number), 32_767]);
  });
});
