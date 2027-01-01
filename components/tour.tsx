"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import type { WordKey } from "@/lib/words";
import { useLanguage } from "./language";
import { useVisitor } from "./visitor";

// The guided tour. Where she is in it is kept on this phone, apart from whether her business is set up.
// Each step names a real screen and marks a real control there with data-tour.

type Stop = { path: string; visitorPath?: string; mark: string };
export const STOPS: Stop[] = [
  { path: "/settings", mark: "profile" },
  { path: "/products", mark: "add-product" },
  { path: "/customers", mark: "add-customer" },
  { path: "/", visitorPath: "/?talk=1", mark: "talk" },
  { path: "/", visitorPath: "/?talk=1", mark: "talk" },
  { path: "/", visitorPath: "/?talk=1", mark: "talk" },
  { path: "/", visitorPath: "/?talk=1", mark: "talk" },
  { path: "/statements", mark: "add-statement" },
  { path: "/reports", mark: "report" },
  { path: "/passport", mark: "passport" },
];

export type TourState = { step: number; open: boolean; finished: boolean; skipped: number[] };
const NONE: TourState = { step: 1, open: false, finished: false, skipped: [] };
const KEY = "sakhibiz-tour";
const CHANGED = "sakhibiz:tour";

export function readTour(raw: string | null): TourState {
  try {
    const saved = JSON.parse(raw ?? "null") as Partial<TourState> | null;
    if (!saved || !Number.isInteger(saved.step) || saved.step! < 1 || saved.step! > STOPS.length) return NONE;
    return { step: saved.step!, open: saved.open === true, finished: saved.finished === true, skipped: (saved.skipped ?? []).filter((n) => Number.isInteger(n)) };
  } catch {
    return NONE;
  }
}
const stored = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
function write(state: TourState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // A phone that keeps nothing: the tour then simply does not stay.
  }
  window.dispatchEvent(new Event(CHANGED));
}
const listen = (changed: () => void) => {
  window.addEventListener(CHANGED, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(CHANGED, changed);
    window.removeEventListener("storage", changed);
  };
};
export const useTour = (): TourState => readTour(useSyncExternalStore(listen, stored, () => null));
/** From step 1 it starts afresh. From a later step it carries on. */
export const startTour = (step: number) => write({ ...readTour(stored()), step, open: true, ...(step === 1 && { finished: false, skipped: [] }) });

/** The card of the step she is on. It sits in the page, so it never covers a button. */
export function Tour() {
  const { say } = useLanguage();
  const visitor = useVisitor();
  const path = usePathname();
  const tour = useTour();
  const stop = STOPS[tour.step - 1]!;
  const href = (visitor && stop.visitorPath) || stop.path;
  const here = path === stop.path;

  useEffect(() => {
    if (!tour.open || !here) return;
    // What the page shows can arrive a moment later, so the page is watched.
    const mark = () => document.querySelectorAll(`[data-tour="${stop.mark}"]`).forEach((one) => one.classList.add("tour-mark"));
    mark();
    const watcher = new MutationObserver(mark);
    watcher.observe(document.body, { childList: true, subtree: true });
    return () => {
      watcher.disconnect();
      document.querySelectorAll(".tour-mark").forEach((one) => one.classList.remove("tour-mark"));
    };
  }, [tour.open, here, stop.mark]);

  if (!tour.open) return null;
  const n = tour.step;
  const key = (part: string) => `t${n}_${part}` as WordKey;
  const last = n === STOPS.length;
  const move = (step: number, skipped = tour.skipped) => write({ ...tour, step, skipped });
  const leave = (skipped: number[]) => write({ step: n, open: false, finished: true, skipped });

  return (
    <aside className="card tour" aria-label={say("tour_title")}>
      <p className="small">{say("tour_step", { n, total: STOPS.length })}</p>
      <progress max={STOPS.length} value={n} aria-label={say("tour_step", { n, total: STOPS.length })} />
      <h2>{say(key("title"))}</h2>
      <p>{say(key("what"))}</p>
      <details key={n} open>
        <summary>{say("tour_do")}</summary>
        <div className="stack">
          <p>{say(key("do"))}</p>
          <h3>{say("tour_why")}</h3>
          <p>{say(key("why"))}</p>
          <h3>{say("tour_after")}</h3>
          <p>{say(key("after"))}</p>
          {visitor && (
            <>
              <h3>{say("tour_example")}</h3>
              <p>{say(key("example"))}</p>
            </>
          )}
        </div>
      </details>
      {here ? <p className="small">{say("tour_here")}</p> : <Link className="button primary" href={href} prefetch={false}>{say("tour_go")}</Link>}
      <div className="pair">
        <button type="button" disabled={n === 1} onClick={() => move(n - 1)}>{say("tour_back")}</button>
        <button type="button" className="primary" onClick={() => (last ? leave(tour.skipped.filter((one) => one !== n)) : move(n + 1, tour.skipped.filter((one) => one !== n)))}>
          {say(last ? "tour_done" : "tour_next")}
        </button>
      </div>
      <div className="pair">
        <button type="button" className="quiet" onClick={() => { const skipped = [...new Set([...tour.skipped, n])].toSorted((a, b) => a - b); if (last) leave(skipped); else move(n + 1, skipped); }}>
          {say("tour_skip")}
        </button>
        <button type="button" className="quiet" onClick={() => write({ ...tour, open: false })}>{say("tour_exit")}</button>
      </div>
    </aside>
  );
}

/** Start, carry on or start again. Shown on the Business page. */
export function TourStarter() {
  const { say } = useLanguage();
  const tour = useTour();
  const begun = tour.step > 1 && !tour.finished;
  return (
    <section className="card stack">
      <h2>{say("tour_title")}</h2>
      <p className="small">{say("tour_help")}</p>
      {tour.finished && <p>✓ {say("tour_finished")}</p>}
      {tour.skipped.length > 0 && <p className="small">{say("tour_skipped", { list: tour.skipped.join(", ") })}</p>}
      <button type="button" className="primary" onClick={() => startTour(begun ? tour.step : 1)}>
        {begun ? say("tour_resume", { n: tour.step }) : say("tour_start")}
      </button>
      {begun && <button type="button" className="quiet" onClick={() => startTour(1)}>{say("tour_restart")}</button>}
    </section>
  );
}
