"use client";

import { useState, type PointerEvent } from "react";
import { showDay } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import type { Analytics } from "@/lib/records";
import { useLanguage } from "./language";

const HEIGHT = 120;

/** Received and spent, side by side for each day, week or month. A tap shows the numbers, and the table has all of them. */
export function Trend({ trend, step }: Pick<Analytics, "trend" | "step">) {
  const { language, say } = useLanguage();
  const most = Math.max(...trend.flatMap((slot) => [slot.receivedPaise, slot.expensePaise]));
  const [chosen, setChosen] = useState(() => trend.findLastIndex((slot) => slot.receivedPaise + slot.expensePaise > 0));
  if (most === 0 || trend.length < 2) return null;
  const wide = 320 / trend.length;
  const bar = Math.max(1.5, Math.min(12, (wide - 3) / 2));
  const height = (paise: number) => (paise === 0 ? 0 : Math.max(2, (paise / most) * HEIGHT));
  const name = (slot: (typeof trend)[number]) => (slot.from === slot.to ? showDay(slot.from, language) : `${showDay(slot.from, language)} – ${showDay(slot.to, language)}`);
  const slot = trend[chosen];
  const point = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setChosen(Math.min(trend.length - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * trend.length))));
  };
  // Flat on the baseline, round at the top.
  const column = (x: number, paise: number) => {
    const h = height(paise);
    const r = Math.min(bar / 2, h, 4);
    return `M${x} ${HEIGHT}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`;
  };
  return (
    <section className="card trend">
      <h2>{say(`trend_${step}`)}</h2>
      <p className="legend small">
        <span className="dot in" /> {say("r_received")} <span className="dot out" /> {say("r_expenses")}
      </p>
      <svg viewBox={`0 0 320 ${HEIGHT + 2}`} role="img" aria-label={say("trendLabel", { amount: formatRupees(most) })} onPointerDown={point} onPointerMove={point}>
        {slot && <rect x={chosen * wide} y="0" width={wide} height={HEIGHT} className="here" />}
        {trend.map((one, at) => (
          <g key={one.from}>
            {one.receivedPaise > 0 && <path className="in-fill" d={column(at * wide + wide / 2 - bar - 1, one.receivedPaise)} />}
            {one.expensePaise > 0 && <path className="out-fill" d={column(at * wide + wide / 2 + 1, one.expensePaise)} />}
          </g>
        ))}
        <line x1="0" x2="320" y1={HEIGHT + 1} y2={HEIGHT + 1} className="base" />
      </svg>
      <p className="ends small" aria-hidden="true">
        <span>{showDay(trend[0]!.from, language)}</span>
        <span>{showDay(trend.at(-1)!.to, language)}</span>
      </p>
      {slot && (
        <p className="readout" aria-live="polite">
          <strong>{name(slot)}</strong>
          <span className="small line">{`${say("r_received")}: ${formatRupees(slot.receivedPaise)} · ${say("r_expenses")}: ${formatRupees(slot.expensePaise)} · ${say("a_sales")}: ${formatRupees(slot.salesPaise)}`}</span>
        </p>
      )}
      <details>
        <summary>{say("asTable")}</summary>
        {/* Wide tables scroll, and the keyboard has to reach them. */}
        {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
        <section className="table" tabIndex={0} aria-label={say("asTable")}>
          <table>
            <thead>
              <tr>
                <th>{say("period")}</th>
                <th>{say("a_sales")}</th>
                <th>{say("r_received")}</th>
                <th>{say("r_expenses")}</th>
              </tr>
            </thead>
            <tbody>
              {trend.filter((one) => one.salesPaise + one.receivedPaise + one.expensePaise > 0).map((one) => (
                <tr key={one.from}>
                  <td>{name(one)}</td>
                  <td>{formatRupees(one.salesPaise)}</td>
                  <td>{formatRupees(one.receivedPaise)}</td>
                  <td>{formatRupees(one.expensePaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </details>
    </section>
  );
}
