"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Passport, Profile } from "@/lib/book";
import { showDay, type Period, type Range } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import { PURPOSES, SECTIONS, START_WITH, passportNumber, type PassportPayload, type Purpose, type Section } from "@/lib/passport-doc";
import { qrPath } from "@/lib/qr";
import { post } from "@/lib/turn-client";
import type { WordKey } from "@/lib/words";
import { Download } from "./download";
import { useLanguage } from "./language";
import { PassportView } from "./passport-view";
import { PeriodPicker } from "./period";
import { Shell } from "./shell";

const LEVELS = ["self_reported", "document_supported", "reconciled", "shg_attested"] as const;
type Made = { id: string; purpose: string; from: string; to: string; issuedAt: string; expiresOn: string; revokedAt: string | null; superseded: boolean; address: string; payload: PassportPayload | null };
type Props = { range: Range & { period: Period | null; bad: boolean }; passport: Passport | null; profile: Profile | null; made: Made[] | null; canSign: boolean; today: string; sample?: PassportPayload | null };
const PROBLEMS: Record<string, WordKey> = { flagged: "pp_flagged", empty: "noPassport", no_key: "pp_noKey", busy: "waitAMinute" };

export function PassportPage({ range, passport, profile, made, canSign, today, sample }: Props) {
  const { language, say, t } = useLanguage();
  const router = useRouter();
  const [purpose, setPurpose] = useState<Purpose | null>(null);
  const [sections, setSections] = useState<Section[]>([]);
  const [days, setDays] = useState<30 | 90 | 180>(90);
  const [agreed, setAgreed] = useState(false);
  const [plain, setPlain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<WordKey | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const flagged = (passport?.reviews.personal ?? 0) > 0;

  async function make() {
    setBusy(true);
    setProblem(null);
    const reply = await post("/api/passports", { action: "make", purpose, sections, from: range.from, to: range.to, days, agreed });
    setBusy(false);
    if (!reply?.ok) return setProblem(reply ? (PROBLEMS[String(reply.body.error)] ?? "saveFailed") : "noAnswer");
    setFresh(String(reply.body.id));
    setPurpose(null);
    setAgreed(false);
    router.refresh();
  }

  return (
    <Shell page="passport" title={say("passport")}>
      <p data-tour="passport">{say("passportIntro")}</p>
      {sample && (
        <>
          <p className="notice">{say("vs_passport")}</p>
          <PassportView payload={sample} />
        </>
      )}
      {fresh && <output className="card">✓ {say("pp_made")}</output>}
      {fresh && made?.filter(({ id }) => id === fresh).map((one) => <OnePassport key={one.id} one={one} today={today} open />)}
      <PeriodPicker page="/passport" period={range.period} range={range} today={today} />
      {range.bad && <p className="notice" role="alert">{say("badDates")}</p>}
      {!passport && <p className="notice" role="alert">{say("loadFailed")}</p>}
      {passport && (
        <>
          <section className="card">
            <h2>{profile?.businessName || profile?.ownerName || "SakhiBiz"}</h2>
            <p className="small">{showDay(range.from, language)} – {showDay(range.to, language)}</p>
            {passport.report.entryCount === 0 ? (
              <p>{say("noPassport")}</p>
            ) : (
              <dl className="facts">
                <dt>{say("r_received")}</dt>
                <dd>{formatRupees(passport.report.receivedPaise)}</dd>
                <dt>{say("customersServed")}</dt>
                <dd>{passport.customerCount}</dd>
                <dt>{say("activeDays")}</dt>
                <dd>{passport.activeDays}</dd>
              </dl>
            )}
          </section>
          <section className="stack">
            <h2>{say("howSure")}</h2>
            <p className="small">{say("v_mayOverlap")}</p>
            <ul className="owed proofs">
              {LEVELS.map((level) => (
                <li key={level}>
                  <span>
                    <strong>{say(`proof_${level}`)}</strong>
                    <span className="small line">{say(`help_${level}`)}</span>
                    <span className="small line">{say("v_ofReceived", { amount: formatRupees(passport.receivedSupport[level]) })}</span>
                  </span>
                  <strong className="owes">{passport.evidence[level]}</strong>
                </li>
              ))}
            </ul>
          </section>
          {flagged && (
            <p className="notice" role="alert">
              {say("pp_flagged")} <Link href="/share" prefetch={false}>{say("shareReviewer")}</Link>
            </p>
          )}
          {!canSign && <p className="notice">{say("pp_noKey")}</p>}
          {canSign && !flagged && passport.report.entryCount > 0 && (
            <section className="card">
              <h2>{say("pp_new")}</h2>
              <p className="ask">{say("pp_forWhom")}</p>
              <div className="chips pick">
                {PURPOSES.map((one) => (
                  <button key={one} aria-pressed={purpose === one} onClick={() => { setPurpose(one); setSections(START_WITH[one]); setAgreed(false); }}>
                    {say(`purpose_${one}`)}
                  </button>
                ))}
              </div>
              {purpose && (
                <>
                  <p className="ask">{say("pp_whatIn")}</p>
                  {SECTIONS.map((section) => (
                    <label key={section} className="agree">
                      <input type="checkbox" checked={sections.includes(section)} onChange={(change) => { setAgreed(false); setSections(change.target.checked ? [...sections, section] : sections.filter((one) => one !== section)); }} />
                      <span>{say(`sec_${section}`)}<span className="small line">{say(`secHelp_${section}`)}</span></span>
                    </label>
                  ))}
                  <p className="small">{say("pp_always")}</p>
                  <fieldset className="chips pick" aria-label={say("howLong")}>
                    {([30, 90, 180] as const).map((one) => (
                      <button key={one} type="button" aria-pressed={days === one} onClick={() => setDays(one)}>{say("daysN", { n: one })}</button>
                    ))}
                  </fieldset>
                  <p className="small">{say("passportNot")}</p>
                  <label className="agree">
                    <input type="checkbox" checked={agreed} onChange={(change) => setAgreed(change.target.checked)} />
                    {say("pp_agree")}
                  </label>
                  {problem && <p className="notice" role="alert">{say(problem)}</p>}
                  <button className="primary big" disabled={!agreed || busy || sections.length === 0} onClick={() => void make()}>{busy ? t.working : say("pp_make")}</button>
                </>
              )}
            </section>
          )}
          <details>
            <summary>{say("pp_plain")}</summary>
            <p className="small">{say("pp_plainHelp")}</p>
            <label className="agree">
              <input type="checkbox" checked={plain} onChange={(change) => setPlain(change.target.checked)} />
              {say("shareAgree")}
            </label>
            <Download address={`/api/reports/download?file=passport&from=${range.from}&to=${range.to}`} label="downloadPdf" disabled={!plain} />
          </details>
        </>
      )}
      {made && made.some(({ id }) => id !== fresh) && (
        <section className="stack">
          <h2>{say("pp_mine")}</h2>
          <ul className="events">{made.filter(({ id }) => id !== fresh).map((one) => <li key={one.id}><OnePassport one={one} today={today} /></li>)}</ul>
        </section>
      )}
    </Shell>
  );
}

function OnePassport({ one, today, open }: { one: Made; today: string; open?: boolean }) {
  const { language, say, t } = useLanguage();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const state = one.revokedAt ? "revoked" : one.expiresOn < today ? "expired" : one.superseded ? "superseded" : "valid";
  const usable = state === "valid" || state === "superseded";
  const purpose = PURPOSES.find((known) => known === one.purpose) ?? "other";
  const { count, path } = qrPath(one.address);
  return (
    <section className="card">
      <p className="person">{passportNumber(one.id)}<span className="small">{say(`purpose_${purpose}`)}, {showDay(one.from, language)} – {showDay(one.to, language)}</span></p>
      <span className="tag" data-state={state}>{say(`v_${state}`)}</span>
      {usable && (
        <details open={open}>
          <summary>{say("pp_show")}</summary>
          <div className="stack">
            <svg className="qr" viewBox={`-4 -4 ${count + 8} ${count + 8}`} role="img" aria-label={say("v_scan")}>
              <rect x="-4" y="-4" width={count + 8} height={count + 8} fill="#fff" />
              <path d={path} fill="#000" />
            </svg>
            <p className="small">{say("pp_qrHelp")}</p>
            <a href={one.address} target="_blank" rel="noreferrer">{say("pp_openCheck")}</a>
            {one.payload && <PassportView payload={one.payload} />}
          </div>
        </details>
      )}
      <Download address={`/api/passports/${one.id}/file`} label="downloadPdf" primary />
      <Download address={`/api/passports/${one.id}/file?as=json`} label="downloadJson" />
      {failed && <p className="notice" role="alert">{say("saveFailed")}</p>}
      {usable && (asking ? (
        <div className="stack">
          <p>{say("pp_endSure")}</p>
          <div className="pair">
            <button className="danger" disabled={busy} onClick={async () => { setBusy(true); const reply = await post("/api/passports", { action: "end", id: one.id }); setBusy(false); setFailed(!reply?.ok); setAsking(false); router.refresh(); }}>{say("pp_end")}</button>
            <button disabled={busy} onClick={() => setAsking(false)}>{t.keepIt}</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setAsking(true)}>{say("pp_end")}</button>
      ))}
    </section>
  );
}
