"use client";

import { showDay, showTime } from "@/lib/dates";
import { claimRows, provenanceRows } from "@/lib/passport-words";
import type { PassportPayload } from "@/lib/passport-doc";
import { useLanguage } from "./language";

/** The content of a signed passport. The same for her and for whoever checks it. */
export function PassportView({ payload }: { payload: PassportPayload }) {
  const { language, say } = useLanguage();
  const who = payload.claims.identity;
  return (
    <section className="card passport">
      {payload.synthetic && <p className="practice">{say("practiceFile")}</p>}
      <h2>{who ? who.businessName || who.ownerName || "SakhiBiz" : say("v_nameHidden")}</h2>
      {who?.businessName && who.ownerName && <p>{who.ownerName}</p>}
      <p className="small">{payload.number} · {say(`purpose_${payload.purpose}`)}</p>
      <p>{showDay(payload.period.from, language)} – {showDay(payload.period.to, language)}</p>
      <dl className="facts">
        {claimRows(payload, say, language).map((row) => (
          <div key={row.name}>
            <dt>{row.name}{row.help && <span className="small line">{row.help}</span>}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      <h3>{say("howSure")}</h3>
      <p className="small">{say("v_mayOverlap")}</p>
      <dl className="facts">
        {provenanceRows(payload, say).map((row) => (
          <div key={row.name}>
            <dt>{row.name}{row.help && <span className="small line">{row.help}</span>}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      {payload.notDisclosed.length > 0 && <p className="small">{say("v_leftOut")}: {payload.notDisclosed.map((one) => say(`sec_${one}`)).join(", ")}</p>}
      <p className="small">{say("v_madeAt")}: {showTime(payload.issuedAt, language)}. {say("v_until")}: {showDay(payload.expiresOn, language)}. {say("v_key")} {payload.issuer.keyId}</p>
    </section>
  );
}
