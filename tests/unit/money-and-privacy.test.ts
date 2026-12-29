import { describe, expect, it } from "vitest";
import { formatRupees, rupeesToPaise } from "@/lib/money";
import { removePrivateNumbers } from "@/lib/redact";

describe("money", () => {
  it("turns rupees into exact paise", () => {
    for (const [text, paise] of [["500", 50_000], ["1200.5", 120_050], ["0.29", 29], ["1.15", 115], ["10000000", 1_000_000_000]] as const) {
      expect(rupeesToPaise(text)).toBe(paise);
    }
    for (const bad of ["", "0", "0.00", "-5", "1.234", "1e3", "1,200", " 5", "10000000.01", "५"]) expect(rupeesToPaise(bad)).toBeNull();
  });
  it("shows rupees the Indian way", () => {
    expect(formatRupees(12_345_600)).toBe("₹1,23,456");
    expect(formatRupees(120_050)).toBe("₹1,200.50");
  });
});

describe("removePrivateNumbers", () => {
  it("removes phone numbers, accounts, UPI ids and bank codes", () => {
    for (const secret of ["9876543210", "+91 98765 43210", "98765-43210", "9 8 7 6 5 4 3 2 1 0", "೯೮೭೬೫೪೩೨೧೦", "९८७६५४३२१०", "1234 5678 9012 3456", "meena@okaxis", "HDFC0001234"]) {
      expect(removePrivateNumbers(`Meena ${secret} paid`)).toBe("Meena [removed] paid");
    }
  });
  it("keeps names and amounts", () => {
    for (const text of ["Meena paid 1,200 for blouse", "ಮೀನಾ 500 ಕೊಟ್ಟರು", "Lakshmi 10000000", "2 blouses, 1500 rupees"]) {
      expect(removePrivateNumbers(text)).toBe(text);
    }
    expect(removePrivateNumbers("ಮೀನಾ ೫೦೦")).toBe("ಮೀನಾ 500");
  });
  it("keeps a numeric date followed by an amount while still removing phone numbers", () => {
    for (const text of ["29-12-2026 500", "2026-12-29 1200", "29.12.2026 500"]) {
      expect(removePrivateNumbers(text)).toBe(text);
    }
    expect(removePrivateNumbers("29-12-2026 9876543210")).toBe("29-12-2026 [removed]");
  });
});
