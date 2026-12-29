import "server-only";
import { showDay, showTime } from "../dates";
import type { Language } from "../languages";
import { claimRows, provenanceRows } from "../passport-words";
import type { PassportPayload } from "../passport-doc";
import { words } from "../words";
import { Pdf } from "./pdf";

/** The signed passport for people. It carries the signed JSON inside, and a code that opens the check. */
export function signedPassportPdf(payload: PassportPayload, signature: string, json: string, address: string, language: Language): Promise<Buffer> {
  const say = words(language);
  const pdf = new Pdf();
  const who = payload.claims.identity;
  pdf.header(say("passport"), [
    ...(who ? [who.businessName, who.ownerName].filter((one): one is string => !!one) : [say("v_nameHidden")]),
    `${showDay(payload.period.from, language)} – ${showDay(payload.period.to, language)}`,
    `${payload.number}  ·  ${say(`purpose_${payload.purpose}`)}`,
  ]);
  if (payload.synthetic) pdf.stamp(say("practiceFile"));
  pdf.text(say("passportNot"), { size: 11, weight: 700 });
  pdf.gap(6);
  pdf.facts(claimRows(payload, say, language).map((row) => ({ name: row.name, value: row.value, help: row.help })));
  pdf.heading(say("howSure"));
  pdf.text(say("v_mayOverlap"), { size: 9 });
  pdf.facts(provenanceRows(payload, say).map((row) => ({ name: row.name, value: row.value, help: row.help })));
  if (payload.notDisclosed.length > 0) {
    pdf.heading(say("v_leftOut"));
    pdf.text(payload.notDisclosed.map((section) => say(`sec_${section}`)).join(", "));
  }
  pdf.heading(say("v_checkTitle"));
  pdf.code(address, [
    say("v_scan"), address,
    `${say("v_madeAt")}: ${showTime(payload.issuedAt, language)}`,
    `${say("v_until")}: ${showDay(payload.expiresOn, language)}`,
    `Ed25519  ·  ${say("v_key")} ${payload.issuer.keyId}`,
    signature,
  ]);
  pdf.attach("sakhibiz-passport.json", json);
  return pdf.finish(`${payload.number}. ${say("v_pdfNote")}`, (n, total) => say("page", { n, total }));
}
