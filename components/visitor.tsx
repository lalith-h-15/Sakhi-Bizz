"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { BLOCKED_EVENT, setVisitorMode } from "@/lib/turn-client";
import { useLanguage } from "./language";
import { startTour, useTour } from "./tour";

const Visitor = createContext(false);
export const useVisitor = () => useContext(Visitor);

/** Wraps the pages while somebody looks at the public sample without signing in. */
export function VisitorProvider({ visitor, children }: { visitor: boolean; children: ReactNode }) {
  useEffect(() => {
    setVisitorMode(visitor);
    return () => setVisitorMode(false);
  }, [visitor]);
  return <Visitor value={visitor}>{children}</Visitor>;
}

export function VisitorBanner() {
  const { say } = useLanguage();
  const visitor = useVisitor();
  const tour = useTour();
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const show = () => setBlocked(true);
    window.addEventListener(BLOCKED_EVENT, show);
    return () => window.removeEventListener(BLOCKED_EVENT, show);
  }, []);
  if (!visitor) return null;
  return (
    <>
      <section className="practice stack">
        <p>{say("vs_banner")}</p>
        {!tour.open && <button type="button" className="primary" onClick={() => startTour(tour.finished ? 1 : tour.step)}>{say("tour_start")}</button>}
        <Link className="button" href="/sign-in" prefetch={false}>{say("vs_own")}</Link>
      </section>
      {blocked && (
        <div className="blocked notice" role="alert">
          <p>{say("vs_blocked")}</p>
          <button type="button" onClick={() => setBlocked(false)}>{say("close")}</button>
        </div>
      )}
    </>
  );
}
