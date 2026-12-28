"use client";

import { useRouter } from "next/navigation";
import { PERIODS, type Period, type Range } from "@/lib/dates";
import { useLanguage } from "./language";

/** Chooses the days for a page. The choice is in the address, so Back works and nothing is remembered elsewhere. */
export function PeriodPicker({ page, period, range, today }: { page: "/reports" | "/passport"; period: Period | null; range: Range; today: string }) {
  const { say } = useLanguage();
  const router = useRouter();
  return (
    <section className="stack" aria-label={say("period")}>
      <div className="chips periods">
        {PERIODS.map((one) => (
          <button key={one} aria-pressed={one === period} onClick={() => router.push(`${page}?period=${one}`)}>
            {say(`p_${one}`)}
          </button>
        ))}
      </div>
      <details open={period === null}>
        <summary>{say("otherDates")}</summary>
        <form className="form" action={page}>
          <div className="pair">
            <div>
              <label htmlFor="from">{say("from")}</label>
              <input id="from" type="date" name="from" required max={today} defaultValue={range.from} key={range.from} />
            </div>
            <div>
              <label htmlFor="to">{say("until")}</label>
              <input id="to" type="date" name="to" required max={today} defaultValue={range.to} key={range.to} />
            </div>
          </div>
          <button>{say("show")}</button>
        </form>
        <form className="form" action={page}>
          <label htmlFor="month">{say("aMonth")}</label>
          <input id="month" type="month" name="month" required max={today.slice(0, 7)} defaultValue={range.to.slice(0, 7)} key={range.to} pattern="\d{4}-\d{2}" />
          <button>{say("show")}</button>
        </form>
      </details>
    </section>
  );
}
