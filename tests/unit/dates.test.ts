import { describe, expect, it } from "vitest";
import { comingDay, indiaToday, isDay, monthRange, pastDay, periodRange, PERIODS, shiftRange, showDay } from "@/lib/dates";
import { readFilter, readRange } from "@/lib/filters";

// A Monday.
const TODAY = "2026-12-28";

describe("business days in India", () => {
  it("changes the day at midnight in India, not in London", () => {
    expect(indiaToday(new Date("2026-12-27T18:29:59Z"))).toBe("2026-12-27");
    expect(indiaToday(new Date("2026-12-27T18:30:00Z"))).toBe("2026-12-28");
  });

  it.each([
    [null, TODAY], ["0 days ago", TODAY], ["1 days ago", "2026-12-27"], ["1 day ago", "2026-12-27"], ["last monday", "2026-12-21"], ["last sunday", "2026-12-27"],
    ["12-25", "2026-12-25"], ["12-31", "2025-12-31"], ["2025-02-28", "2025-02-28"], ["2026-12-29", null], ["2025-02-29", null], ["02-30", null], ["some day", null], ["2010-01-01", null],
  ])("a past day: %s is %s", (said, day) => expect(pastDay(said, TODAY)).toBe(day));

  it.each([
    [null, null], ["in 3 days", "2026-12-31"], ["next friday", "2027-01-01"], ["next monday", "2027-01-04"], ["01-05", "2027-01-05"], ["2026-12-27", null], ["2030-01-01", null],
  ])("a coming day: %s is %s", (said, day) => expect(comingDay(said, TODAY)).toBe(day));

  it("knows what is a day", () => {
    expect(["2026-02-28", "2024-02-29"].every(isDay)).toBe(true);
    expect(["2026-02-29", "2026-13-01", "26-01-01", "", null, 20261228].some(isDay)).toBe(false);
  });
});

describe("report periods", () => {
  it("covers the days it says", () => {
    expect(Object.fromEntries(PERIODS.map((period) => [period, Object.values(periodRange(period, TODAY)).join(" ")]))).toEqual({
      today: "2026-12-28 2026-12-28", yesterday: "2026-12-27 2026-12-27", last7: "2026-12-22 2026-12-28", thisWeek: "2026-12-28 2026-12-28", lastWeek: "2026-12-21 2026-12-27",
      thisMonth: "2026-12-01 2026-12-28", lastMonth: "2026-11-01 2026-11-30", thisYear: "2026-01-01 2026-12-28", lastYear: "2025-01-01 2025-12-31",
    });
  });

  it("steps back and forward by the same length, and never into the future", () => {
    expect(shiftRange({ from: TODAY, to: TODAY }, -1, TODAY)).toEqual({ from: "2026-12-27", to: "2026-12-27" });
    expect(shiftRange({ from: TODAY, to: TODAY }, 1, TODAY)).toBeNull();
    // March is longer than February, and the month that is still running ends today.
    expect(shiftRange({ from: "2026-03-01", to: "2026-03-31" }, -1, TODAY)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(shiftRange({ from: "2026-12-01", to: TODAY }, -1, TODAY)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(shiftRange({ from: "2026-11-01", to: "2026-11-30" }, 1, TODAY)).toEqual({ from: "2026-12-01", to: TODAY });
    expect(shiftRange({ from: "2026-12-10", to: "2026-12-12" }, -1, TODAY)).toEqual({ from: "2026-12-07", to: "2026-12-09" });
  });

  it("reads months and dates from the address, and says when they make no sense", () => {
    expect(monthRange("2024-02", TODAY)).toEqual({ from: "2024-02-01", to: "2024-02-29" });
    expect(readRange({ month: "2026-11" }, "today", TODAY)).toMatchObject({ from: "2026-11-01", to: "2026-11-30", bad: false });
    expect(readRange({ from: "2025-01-05", to: "2025-01-09" }, "today", TODAY)).toMatchObject({ from: "2025-01-05", to: "2025-01-09", bad: false });
    expect(readRange({ from: "2026-12-20", to: "2027-01-09" }, "today", TODAY)).toMatchObject({ to: TODAY, bad: false });
    expect(readRange({}, "thisYear", TODAY)).toMatchObject({ period: "thisYear", from: "2026-01-01" });
    for (const query of [{ from: "2026-12-20", to: "2026-12-10" }, { from: "2027-01-01" }, { month: "2027-01" }, { month: "x" }, { from: "'; drop" }, { period: "forever" }]) {
      expect(readRange(query, "thisYear", TODAY)).toEqual({ from: TODAY, to: TODAY, period: "today", bad: true });
    }
  });

  it("keeps only filters that make sense", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(readFilter({ from: "2026-12-01", to: "x", customer: id, kind: "expense", q: " bus ", before: "2026-12-05_12" })).toEqual({
      from: "2026-12-01", customerId: id, kinds: ["expense"], search: "bus", before: { on: "2026-12-05", seq: 12 } });
    expect(readFilter({ kind: "reversed" })).toEqual({ status: "reversed" });
    expect(readFilter({ customer: "1 or 1=1", kind: "loan", before: "2026-12-05_x", q: " " })).toEqual({});
  });

  it("writes days with the digits she knows from her phone", () => {
    expect(showDay(TODAY, "en")).toContain("28");
    for (const language of ["kn", "hi"] as const) expect(showDay(TODAY, language)).toMatch(/28.*2026/);
  });
});
