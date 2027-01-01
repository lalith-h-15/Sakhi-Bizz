"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { Profile } from "@/lib/book";
import { BUSINESS_TYPES, ENTRY_WAYS, UNITS, type Unit } from "@/lib/catalogue";
import { indiaToday } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import { inRupees, readAmount } from "@/lib/read-amount";
import type { CatalogueItem } from "@/lib/records";
import { starterItemsFor, type BusinessType } from "@/lib/starter-catalogues";
import { post } from "@/lib/turn-client";
import type { WordKey } from "@/lib/words";
import { Icon, type IconName } from "./icons";
import { useLanguage } from "./language";
import { Languages } from "./shell";
import { startTour } from "./tour";

type Row = { key: string; id: string | null; name: string; priceText: string; unit: Unit; kind: "product" | "service"; category: string | null; otherNames: string | null; removed: boolean };
type Step = "welcome" | "business" | "items" | "review" | "done";
const NUMBER: Record<Step, number> = { welcome: 1, business: 2, items: 3, review: 4, done: 4 };
const PROMISES: [IconName, WordKey][] = [["book", "ob_welcomeKeep"], ["people", "ob_welcomeCustomers"], ["match", "ob_welcomeMoney"]];

const fromList = (items: CatalogueItem[]): Row[] =>
  items.filter((item) => item.active).map((item) => ({
    key: item.id, id: item.id, name: item.name, priceText: inRupees(item.pricePaise), unit: item.unit, kind: item.kind, category: item.category, otherNames: item.otherNames, removed: false,
  }));

/** The first setup: welcome, her business, what she sells, a check. It is finished only by her last tap. */
export function Onboarding({ profile, items }: { profile: Profile | null; items: CatalogueItem[] }) {
  const { language, say, t } = useLanguage();
  const [step, setStep] = useState<Step>("welcome");
  const [ownerName, setOwnerName] = useState(profile?.ownerName ?? "");
  const [businessName, setBusinessName] = useState(profile?.businessName ?? "");
  const [businessType, setBusinessType] = useState<BusinessType | "">(profile?.businessType ?? "");
  const [homeBased, setHomeBased] = useState(profile?.homeBased ?? false);
  const [place, setPlace] = useState(profile?.place ?? "");
  const [contact, setContact] = useState(profile?.contact ?? "");
  const [practice, setPractice] = useState(profile?.practice ?? false);
  const [way, setWay] = useState(profile?.entryPreference ?? "voice");
  const [rows, setRows] = useState<Row[]>(() => fromList(items));
  const [problem, setProblem] = useState<WordKey | null>(null);
  const [busy, setBusy] = useState(false);
  const nextKey = useRef(0);

  const kept = rows.filter((row) => !row.removed);
  const taken = new Set(kept.map((row) => row.name.trim().toLowerCase()));
  const ideas = businessType ? starterItemsFor(businessType).filter((one) => !taken.has(one.name.toLowerCase())) : [];
  const profileBody = (onboardingCompleted?: true) => ({
    ownerName: ownerName.trim(), businessName: businessName.trim(), language, businessType: businessType || null, homeBased,
    entryPreference: way, practice, place: place.trim(), contact: contact.trim(), ...(onboardingCompleted && { onboardingCompleted }),
  });
  const go = (next: Step) => {
    setProblem(null);
    setStep(next);
    window.scrollTo(0, 0);
  };
  const add = (row: Omit<Row, "key" | "id" | "removed" | "otherNames">) =>
    setRows((before) => [...before, { ...row, key: `new-${nextKey.current++}`, id: null, otherNames: null, removed: false }]);
  const change = (key: string, part: Partial<Row>) => setRows((before) => before.map((row) => (row.key === key ? { ...row, ...part } : row)));

  async function saveBusiness(event: React.FormEvent) {
    event.preventDefault();
    if (!businessName.trim()) return setProblem("ob_needName");
    if (!businessType) return setProblem("ob_needType");
    setBusy(true);
    const reply = await post("/api/profile", profileBody());
    setBusy(false);
    if (!reply?.ok) return setProblem("saveFailed");
    go("items");
  }

  function check() {
    if (kept.length === 0) return setProblem("ob_needItem");
    if (kept.some((row) => !row.name.trim() || !readAmount(row.priceText))) return setProblem("ob_badItem");
    if (taken.size !== kept.length) return setProblem("ob_sameName");
    go("review");
  }

  async function finish() {
    setBusy(true);
    setProblem(null);
    const today = indiaToday();
    for (const row of rows) {
      if (row.removed && !row.id) continue;
      const reply = await post("/api/products", {
        id: row.id, name: row.name.trim(), otherNames: row.otherNames, kind: row.kind, unit: row.unit, category: row.category, active: !row.removed,
        pricePaise: readAmount(row.priceText), from: today,
      });
      // "exists": an earlier, interrupted try has saved it already.
      if (!reply?.ok && reply?.body.result !== "exists") {
        setBusy(false);
        return setProblem("saveFailed");
      }
      // Remembered, so that trying again changes the item and does not add it twice.
      if (typeof reply.body.id === "string") change(row.key, { id: reply.body.id });
    }
    const done = await post("/api/profile", profileBody(true));
    setBusy(false);
    if (!done?.ok) return setProblem("saveFailed");
    go("done");
  }

  const alert = problem && <p className="notice" role="alert">{say(problem)}</p>;

  return (
    <main className="screen setup">
      <p className="brand-large">SakhiBiz</p>
      <Languages />
      {step !== "done" && (
        <>
          <p className="small">{say("ob_progress", { n: NUMBER[step], total: 4 })}</p>
          <progress max={4} value={NUMBER[step]} aria-label={say("ob_progress", { n: NUMBER[step], total: 4 })} />
        </>
      )}

      {step === "welcome" && (
        <section className="stack welcome">
          <h1>{say("welcome")}</h1>
          <ul className="promises">
            {PROMISES.map(([icon, text]) => (
              <li key={text} className="card">
                <Icon name={icon} />
                <span>{say(text)}</span>
              </li>
            ))}
          </ul>
          <button className="primary big" onClick={() => go("business")}>{say("ob_start")}</button>
          <p className="small">{say("whoReads")}</p>
        </section>
      )}

      {step === "business" && (
        <form onSubmit={(event) => void saveBusiness(event)} className="card form">
          <h1>{say("ob_step1")}</h1>
          <label htmlFor="ob-business">{say("businessName")}</label>
          <input id="ob-business" maxLength={80} autoComplete="organization" value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
          <label htmlFor="ob-type">{say("businessType")}</label>
          <select id="ob-type" value={businessType} onChange={(e) => setBusinessType(e.target.value as BusinessType | "")}>
            <option value="">{say("chooseOne")}</option>
            {BUSINESS_TYPES.map((one) => (
              <option key={one} value={one}>{say(`type_${one}`)}</option>
            ))}
          </select>
          <label className="agree">
            <input type="checkbox" checked={homeBased} onChange={(e) => setHomeBased(e.target.checked)} />
            {say("homeBasedAsk")}
          </label>
          <label htmlFor="ob-owner">{say("ownerName")}</label>
          <input id="ob-owner" maxLength={80} autoComplete="name" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
          <label htmlFor="ob-place">{say("ob_place")}</label>
          <input id="ob-place" maxLength={80} value={place} onChange={(e) => setPlace(e.target.value)} />
          <label htmlFor="ob-contact">{say("ob_contact")}</label>
          <input id="ob-contact" type="tel" maxLength={80} autoComplete="tel" value={contact} onChange={(e) => setContact(e.target.value)} />
          <fieldset className="ways">
            <legend>{say("howToWrite")}</legend>
            {ENTRY_WAYS.map((one) => (
              <button key={one} type="button" className="choice" aria-pressed={way === one} onClick={() => setWay(one)}>
                {say(`way_${one}`)}
                <span className="small line">{say(`wayHelp_${one}`)}</span>
              </button>
            ))}
          </fieldset>
          {!profile?.practice && (
            <label className="agree">
              <input type="checkbox" checked={practice} onChange={(e) => setPractice(e.target.checked)} />
              <span>
                {say("practiceAsk")}
                <span className="small line">{say("practiceHelp")}</span>
              </span>
            </label>
          )}
          {alert}
          <button className="primary big" disabled={busy}>{busy ? t.working : say("nextStep")}</button>
        </form>
      )}

      {step === "items" && (
        <section className="stack">
          <h1>{say("ob_step2")}</h1>
          <p>{say("ob_itemsHelp")}</p>
          <ul className="events">
            {kept.map((row, index) => (
              <li key={row.key} className="card form" data-testid="ob-item">
                <label htmlFor={`name-${row.key}`}>{say("itemName")} {index + 1}</label>
                <input id={`name-${row.key}`} maxLength={80} value={row.name} onChange={(e) => change(row.key, { name: e.target.value })} />
                <div className="pair">
                  <div>
                    <label htmlFor={`price-${row.key}`}>{say("itemPrice")}</label>
                    <input id={`price-${row.key}`} inputMode="decimal" maxLength={14} value={row.priceText} onChange={(e) => change(row.key, { priceText: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor={`unit-${row.key}`}>{say("itemUnit")}</label>
                    <select id={`unit-${row.key}`} value={row.unit} onChange={(e) => change(row.key, { unit: e.target.value as Unit })}>
                      {UNITS.map((unit) => <option key={unit} value={unit}>{say(`unit_${unit}`)}</option>)}
                    </select>
                  </div>
                </div>
                <button type="button" className="quiet" aria-label={`${say("ob_remove")}: ${row.name}`} onClick={() => change(row.key, { removed: true })}>
                  {say("ob_remove")}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => add({ name: "", priceText: "", unit: "piece", kind: "service", category: null })}>{say("addProduct")}</button>
          {ideas.length > 0 && (
            <div className="stack">
              <p className="small">{say("ob_suggestions")}</p>
              <div className="chips">
                {ideas.map((idea) => (
                  <button key={idea.name} type="button" onClick={() => add({ name: idea.name, priceText: inRupees(idea.pricePaise), unit: idea.unit, kind: idea.kind, category: idea.category })}>
                    + {idea.name} {formatRupees(idea.pricePaise)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {alert}
          <button className="primary big" onClick={check}>{say("nextStep")}</button>
          <button type="button" className="quiet" onClick={() => go("business")}>{say("back")}</button>
        </section>
      )}

      {step === "review" && (
        <section className="stack">
          <h1>{say("ob_review")}</h1>
          <div className="card">
            <dl className="facts">
              <dt>{say("businessName")}</dt>
              <dd>{businessName}</dd>
              <dt>{say("businessType")}</dt>
              <dd>{businessType && say(`type_${businessType}`)}</dd>
            </dl>
            <h2>{say("products")}</h2>
            <ul className="owed">
              {kept.map((row) => (
                <li key={row.key}>
                  <span>{row.name}</span>
                  <strong className="owes">{formatRupees(readAmount(row.priceText) ?? 0)} <span className="small">{say(`per_${row.unit}`)}</span></strong>
                </li>
              ))}
            </ul>
          </div>
          <p className="small">{say("ob_priceRule")}</p>
          {alert}
          <button className="primary big" disabled={busy} onClick={() => void finish()}>{busy ? t.working : say("ob_confirm")}</button>
          <button type="button" className="quiet" disabled={busy} onClick={() => go("items")}>{say("back")}</button>
        </section>
      )}

      {step === "done" && (
        <section className="card stack">
          <h1>{say("ob_ready")}</h1>
          <Link className="button primary big" href="/today" prefetch={false} onClick={() => startTour(1)}>{say("ob_showMe")}</Link>
          <Link className="button" href="/today" prefetch={false}>{say("ob_goDashboard")}</Link>
        </section>
      )}
    </main>
  );
}
