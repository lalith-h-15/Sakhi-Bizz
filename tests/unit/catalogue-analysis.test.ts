import { describe, expect, it } from "vitest";
import { compareParts, change, earlierRange, insights, trendOf, type Figures } from "@/lib/analysis";
import { findListed, linePrice, readQuantity } from "@/lib/catalogue";
import { readAmount } from "@/lib/read-amount";

describe("price list", () => {
  const list = [{ name: "Blouse stitching", otherNames: "ಬ್ಲೌಸ್, choli" }, { name: "Silk blouse", otherNames: null }, { name: "Saree fall", otherNames: null }];
  it("finds what she said, also by another name, and never chooses between two", () => {
    expect(findListed("saree falls", list).map(({ name }) => name)).toEqual(["Saree fall"]);
    expect(findListed("ಬ್ಲೌಸ್", list).map(({ name }) => name)).toEqual(["Blouse stitching"]);
    expect(findListed("blouse", list)).toHaveLength(2);
    expect([findListed("kurta", list), findListed(null, list)]).toEqual([[], []]);
  });
  it("FIN-28 multiplies price and quantity in whole paise", () => {
    expect([linePrice(35_000, 2_000), linePrice(12_550, 1_500), linePrice(1, 500), linePrice(999_999_999, 100_000)]).toEqual([70_000, 18_825, 1, 99_999_999_900]);
    expect([readQuantity("2"), readQuantity("2.5"), readQuantity("0"), readQuantity("-1"), readQuantity("1.2345")]).toEqual([2_000, 2_500, null, null, null]);
    expect([readAmount("₹1,250.5"), readAmount("೧೨೫೦"), readAmount("१२५०"), readAmount("0"), readAmount("1e3")]).toEqual([125_050, 125_000, 125_000, null, null]);
  });
});

describe("comparing two periods (FIN-29, FIN-30)", () => {
  it.each([
    ["a running month with the same days before", "2026-12-01", "2026-12-29", "2026-11-01", "2026-11-29"],
    ["a whole month with the whole one before", "2026-12-01", "2026-12-31", "2026-11-01", "2026-11-30"],
    ["31 March days do not run into the next month", "2026-03-01", "2026-03-30", "2026-02-01", "2026-02-28"],
    ["a week with the same weekdays", "2026-12-21", "2026-12-27", "2026-12-14", "2026-12-20"],
    ["one day with that weekday", "2026-12-29", "2026-12-29", "2026-12-22", "2026-12-22"],
    ["a year with the year before", "2026-01-01", "2026-12-29", "2025-01-01", "2025-12-29"],
    ["ten chosen days with the ten before", "2026-12-05", "2026-12-14", "2026-11-25", "2026-12-04"],
  ])("%s", (_name, from, to, before, until) => {
    expect(earlierRange({ from, to })).toEqual({ from: before, to: until });
  });

  it("has no percentage when there was nothing before", () => {
    expect([change(150, 100), change(50, 100), change(100, 0), change(0, 0)]).toEqual([50, -50, null, null]);
    expect([trendOf(110, 100), trendOf(109, 100), trendOf(90, 100), trendOf(5, 0), trendOf(0, 5), trendOf(0, 0)]).toEqual(["growing", "steady", "declining", "new", "stopped", "steady"]);
  });

  it("compares an item by its place on the list, also after its name changed, and shows what stopped", () => {
    const part = (id: string | null, name: string, paise: number) => ({ id, name, orders: 1, paise });
    expect(compareParts([part("a", "Blouse new", 200)], [part("a", "Blouse", 100), part(null, "Kurta", 50)])).toMatchObject([{ name: "Blouse new", percent: 100, trend: "growing" }, { name: "Kurta", trend: "stopped", paise: 0 }]);
  });
});

describe("remarks", () => {
  const item = (name: string, orders: number, paise: number) => ({ id: name, name, kind: "service" as const, unit: "piece", category: null, quantityMilli: orders * 1000, orders, paise });
  const figures = (items: ReturnType<typeof item>[], more: Partial<Figures> = {}): Figures => ({
    salesPaise: items.reduce((sum, { paise }) => sum + paise, 0), orderCount: items.reduce((sum, { orders }) => sum + orders, 0), averagePaise: null, items, categories: [], methods: [],
    bank: { undecidedIn: 0, undecidedInPaise: 0, undecidedOut: 0, undecidedOutPaise: 0 }, ...more,
  });
  const money = { receivedPaise: 0, expensePaise: 0, refundPaise: 0, incomePaise: 0, duePaise: 0, customers: [] };

  it("carry the numbers they rest on", () => {
    const list = insights(figures([item("Blouse", 3, 90_000), item("Fall", 1, 10_000)]), figures([item("Blouse", 2, 60_000), item("Fall", 2, 20_000)]), money);
    expect(list).toEqual([
      { say: "i_salesUp", percent: 25, paise: 100_000, beforePaise: 80_000 }, { say: "i_itemUp", name: "Blouse", percent: 50, paise: 90_000, beforePaise: 60_000 },
      { say: "i_itemDown", name: "Fall", percent: 50, paise: 10_000, beforePaise: 20_000 }, { say: "i_topItem", name: "Blouse", percent: 90, paise: 90_000 }]);
  });

  it("say nothing from one order, and nothing from no records", () => {
    expect(insights(figures([item("Blouse", 1, 90_000)]), figures([item("Blouse", 1, 10_000)]), money)).toEqual([]);
    expect(insights(figures([]), figures([]), money)).toEqual([]);
  });

  it("point to money that is still undecided", () => {
    const bank = { undecidedIn: 2, undecidedInPaise: 18_000, undecidedOut: 1, undecidedOutPaise: 5_000 };
    expect(insights(figures([], { bank }), figures([]), money)).toEqual([{ say: "i_undecided", count: 3, paise: 23_000 }]);
  });
});
