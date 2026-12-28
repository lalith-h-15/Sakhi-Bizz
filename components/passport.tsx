"use client";

import { useState } from "react";
import type { Passport, Profile } from "@/lib/book";
import { indiaToday, showDay, type Period, type Range } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import { Download } from "./download";
import { useLanguage } from "./language";
import { PeriodPicker } from "./period";
import { Shell } from "./shell";

const LEVELS = ["self_reported", "document_supported", "reconciled", "shg_attested"] as const;

export function PassportPage({ range, passport, profile }: { range: Range & { period: Period | null; bad: boolean }; passport: Passport | null; profile: Profile | null }) {
  const { language, say } = useLanguage();
  const [agreed, setAgreed] = useState(false);
  const days = `${showDay(range.from, language)} – ${showDay(range.to, language)}`;

  return (
    <Shell page="passport" title={say("passport")}>
      <p>{say("passportIntro")}</p>
      <PeriodPicker page="/passport" period={range.period} range={range} today={indiaToday()} />
      {range.bad && (
        <p className="notice" role="alert">
          {say("badDates")}
        </p>
      )}
      {!passport && (
        <p className="notice" role="alert">
          {say("loadFailed")}
        </p>
      )}
      {passport && (
        <>
          <section className="card passport">
            <h2>{profile?.businessName || profile?.ownerName || "SakhiBiz"}</h2>
            {profile?.businessName && profile.ownerName && <p>{profile.ownerName}</p>}
            <p className="small">{days}</p>
            {passport.report.entryCount === 0 && <p>{say("noPassport")}</p>}
            <dl className="facts">
              <dt>{say("r_received")}</dt>
              <dd>{formatRupees(passport.report.receivedPaise)}</dd>
              <dt>{say("r_orders")}</dt>
              <dd>{formatRupees(passport.report.orderValuePaise)}</dd>
              <dt>{say("r_expenses")}</dt>
              <dd>{formatRupees(passport.report.expensePaise)}</dd>
              <dt>{say("r_due")}</dt>
              <dd>{formatRupees(passport.report.duePaise)}</dd>
              <dt>{say("customersServed")}</dt>
              <dd>{passport.customerCount}</dd>
              <dt>{say("returning")}</dt>
              <dd>{passport.returningCount}</dd>
              <dt>{say("activeDays")}</dt>
              <dd>{passport.activeDays}</dd>
              <dt>{say("activeMonths")}</dt>
              <dd>{passport.activeMonths}</dd>
              {passport.firstOn && (
                <>
                  <dt>{say("activeSince")}</dt>
                  <dd>{showDay(passport.firstOn, language)}</dd>
                </>
              )}
            </dl>
          </section>
          <section className="stack">
            <h2>{say("howSure")}</h2>
            <ul className="owed proofs">
              {LEVELS.map((level) => (
                <li key={level}>
                  <span>
                    <strong>{say(`proof_${level}`)}</strong>
                    <span className="small line">{say(`help_${level}`)}</span>
                  </span>
                  <strong className="owes">{passport.evidence[level]}</strong>
                </li>
              ))}
            </ul>
          </section>
          <section className="card">
            <h2>{say("shareTitle")}</h2>
            <p>{say("shareWhat")}</p>
            <p className="small">{say("passportNot")}</p>
            <label className="agree">
              <input type="checkbox" checked={agreed} onChange={(change) => setAgreed(change.target.checked)} />
              {say("shareAgree")}
            </label>
            <Download address={`/api/reports/download?file=passport&from=${range.from}&to=${range.to}`} label="downloadPdf" disabled={!agreed} primary />
          </section>
        </>
      )}
    </Shell>
  );
}
