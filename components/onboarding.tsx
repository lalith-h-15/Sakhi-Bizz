"use client";

import Link from "next/link";
import { useState } from "react";
import type { Profile } from "@/lib/book";
import { BUSINESS_TYPES } from "@/lib/catalogue";
import { indiaToday } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import { readAmount } from "@/lib/read-amount";
import { starterItemsFor, type BusinessType, type StarterItem } from "@/lib/starter-catalogues";
import { post } from "@/lib/turn-client";
import { useLanguage } from "./language";
import { Languages, Shell } from "./shell";

type EditableItem = StarterItem & { key: string; selected: boolean; priceText: string };

function toEditable(items: StarterItem[]): EditableItem[] {
  return items.map((item, idx) => ({
    ...item,
    key: `${idx}-${item.name}`,
    selected: idx < 5,
    priceText: String(Math.round(item.pricePaise / 100)),
  }));
}

export function Onboarding({ profile }: { profile: Profile | null }) {
  const { language, say, t } = useLanguage();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [businessName, setBusinessName] = useState(profile?.businessName ?? "");
  const [ownerName, setOwnerName] = useState(profile?.ownerName ?? "");
  const [businessType, setBusinessType] = useState<BusinessType>(profile?.businessType ?? "tailoring");
  const [homeBased, setHomeBased] = useState(profile?.homeBased ?? true);
  const [items, setItems] = useState<EditableItem[]>(() => toEditable(starterItemsFor(profile?.businessType ?? "tailoring")));
  const [customName, setCustomName] = useState("");
  const [customPrice, setCustomPrice] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState(0);

  function changeType(next: BusinessType) {
    setBusinessType(next);
    setItems(toEditable(starterItemsFor(next)));
  }

  function addCustom() {
    const trimmed = customName.trim();
    const paise = readAmount(customPrice);
    if (!trimmed || !paise) return;
    setItems((prev) => [
      ...prev,
      {
        key: `custom-${Date.now()}`,
        name: trimmed,
        kind: "service",
        unit: "piece",
        category: "Custom",
        pricePaise: paise,
        priceText: String(Math.round(paise / 100)),
        selected: true,
      },
    ]);
    setCustomName("");
    setCustomPrice("");
  }

  async function saveStep1(e: React.FormEvent) {
    e.preventDefault();
    if (!businessName.trim()) {
      setError("Please enter your business name.");
      return;
    }
    setSaving(true);
    setError(null);
    const reply = await post("/api/profile", {
      ownerName: ownerName.trim(),
      businessName: businessName.trim(),
      language,
      businessType,
      homeBased,
      entryPreference: profile?.entryPreference ?? "voice",
      practice: profile?.practice ?? false,
      onboardingCompleted: true,
    });
    setSaving(false);
    if (!reply?.ok) {
      setError(say("saveFailed"));
      return;
    }
    setStep(2);
  }

  async function saveStep2() {
    setSaving(true);
    setError(null);
    const today = indiaToday();
    const chosen = items.filter((item) => item.selected && item.name.trim());
    let count = 0;
    for (const item of chosen) {
      const paise = readAmount(item.priceText) ?? item.pricePaise;
      const reply = await post("/api/products", {
        id: null,
        name: item.name.trim(),
        otherNames: null,
        kind: item.kind,
        unit: item.unit,
        category: item.category || null,
        active: true,
        pricePaise: paise,
        from: today,
      });
      if (reply?.ok) count++;
    }
    setSaving(false);
    setSavedCount(count);
    setStep(3);
  }

  return (
    <Shell page="today" title={say("ob_title")}>
      <p className="small">{say("stepOf", { n: step, total: 3 })}</p>

      {step === 1 && (
        <form onSubmit={(e) => void saveStep1(e)} className="card stack form">
          <h2>{say("ob_step1")}</h2>
          <p className="small">{say("ob_intro")}</p>
          <Languages />
          <label htmlFor="ob-business">{say("businessName")} *</label>
          <input id="ob-business" required maxLength={80} value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="e.g. Meena Tailoring Studio" />
          <label htmlFor="ob-owner">{say("ownerName")}</label>
          <input id="ob-owner" maxLength={80} value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
          <label htmlFor="ob-type">{say("businessType")}</label>
          <select id="ob-type" value={businessType} onChange={(e) => changeType(e.target.value as BusinessType)}>
            {BUSINESS_TYPES.map((one) => (
              <option key={one} value={one}>
                {say(`type_${one}`)}
              </option>
            ))}
          </select>
          <label className="agree">
            <input type="checkbox" checked={homeBased} onChange={(e) => setHomeBased(e.target.checked)} />
            {say("homeBasedAsk")}
          </label>
          {error && <p className="notice" role="alert">{error}</p>}
          <button className="primary big" disabled={saving}>
            {saving ? t.working : say("nextStep")}
          </button>
        </form>
      )}

      {step === 2 && (
        <section className="card stack">
          <h2>{say("ob_step2")}</h2>
          <p className="small">{say("ob_priceRule")}</p>
          <div className="stack">
            {items.map((item) => (
              <label key={item.key} className="agree">
                <input
                  type="checkbox"
                  checked={item.selected}
                  onChange={(e) =>
                    setItems((prev) => prev.map((one) => (one.key === item.key ? { ...one, selected: e.target.checked } : one)))
                  }
                />
                <span style={{ flex: 1 }}>
                  <strong>{item.name}</strong>
                  <span className="small line">{item.category} · {say(`unit_${item.unit}`)}</span>
                </span>
                <input
                  aria-label={`${item.name} price`}
                  type="text"
                  inputMode="decimal"
                  style={{ width: 96 }}
                  value={item.priceText}
                  onChange={(e) =>
                    setItems((prev) => prev.map((one) => (one.key === item.key ? { ...one, priceText: e.target.value } : one)))
                  }
                />
              </label>
            ))}
          </div>
          <div className="stack form">
            <label htmlFor="ob-custom-name">{say("ob_addCustom")}</label>
            <input id="ob-custom-name" maxLength={80} value={customName} onChange={(e) => setCustomName(e.target.value)} placeholder="Service or product name" />
            <input aria-label="Custom item price" type="text" inputMode="decimal" value={customPrice} onChange={(e) => setCustomPrice(e.target.value)} placeholder="Price in ₹" />
            <button type="button" onClick={addCustom}>
              {say("addProduct")}
            </button>
          </div>
          {error && <p className="notice" role="alert">{error}</p>}
          <button className="primary big" disabled={saving} onClick={() => void saveStep2()}>
            {saving ? t.working : say("ob_finish")}
          </button>
          <button type="button" onClick={() => setStep(3)}>
            {say("ob_skipProducts")}
          </button>
        </section>
      )}

      {step === 3 && (
        <section className="card stack">
          <h2>{say("ob_ready")}</h2>
          <dl className="facts">
            <dt>{say("businessName")}</dt>
            <dd>{businessName}</dd>
            <dt>{say("businessType")}</dt>
            <dd>{say(`type_${businessType}`)}</dd>
            <dt>{say("products")}</dt>
            <dd>{savedCount}</dd>
            <dt>{say("language")}</dt>
            <dd>{language.toUpperCase()}</dd>
          </dl>
          <p className="small">
            {items.filter((i) => i.selected).length > 0
              ? `Example saved price: ${formatRupees(readAmount(items.find((i) => i.selected)!.priceText) ?? 0)}`
              : say("ob_priceRule")}
          </p>
          <Link className="button primary big" href="/today" prefetch={false}>
            {say("ob_goDashboard")}
          </Link>
        </section>
      )}
    </Shell>
  );
}
