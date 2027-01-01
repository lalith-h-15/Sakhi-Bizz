"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { UNITS } from "@/lib/catalogue";
import { addDays, showDay } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import { inRupees, readAmount } from "@/lib/read-amount";
import type { CatalogueItem } from "@/lib/records";
import { post } from "@/lib/turn-client";
import type { WordKey } from "@/lib/words";
import { useLanguage } from "./language";
import { Shell } from "./shell";

export function Products({ items, today }: { items: CatalogueItem[] | null; today: string }) {
  const { language, say } = useLanguage();
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const categories = [...new Set((items ?? []).map(({ category }) => category).filter((one): one is string => !!one))];
  const done = () => {
    setOpen(null);
    setSaved(true);
    router.refresh();
  };
  const list = (active: boolean) => (items ?? []).filter((item) => item.active === active);

  const line = (item: CatalogueItem) =>
    open === item.id ? (
      <li key={item.id}>
        <ItemForm item={item} today={today} categories={categories} onDone={done} onCancel={() => setOpen(null)} />
      </li>
    ) : (
      <li key={item.id} className="card">
        <div className="event-main">
          <p className="person">{item.name}</p>
          <p className="price">
            {item.pricePaise === null ? say("noPrice") : formatRupees(item.pricePaise)} <span className="small">{say(`per_${item.unit}`)}</span>
          </p>
        </div>
        <p className="small">{[say(item.kind === "product" ? "aProduct" : "aService"), item.category].filter(Boolean).join(" · ")}</p>
        {item.otherNames && <p className="small">{say("otherNames", { names: item.otherNames })}</p>}
        {item.prices.length > 1 && (
          <details>
            <summary>{say("priceHistory")}</summary>
            <ul className="owed">
              {item.prices.map((price) => (
                <li key={`${price.from} ${price.addedAt}`}>
                  {say("priceFrom", { day: showDay(price.from, language) })}
                  <strong className="owes">{formatRupees(price.paise)}</strong>
                </li>
              ))}
            </ul>
          </details>
        )}
        <button className="quiet" aria-label={`${say("edit")}: ${item.name}`} onClick={() => { setSaved(false); setOpen(item.id); }}>
          {say("edit")}
        </button>
      </li>
    );

  return (
    <Shell page="products" title={say("products")}>
      <p>{say("productsIntro")}</p>
      {saved && (
        <output className="card">
          ✓ {say("itemSaved")}
        </output>
      )}
      {!items && (
        <p className="notice" role="alert">
          {say("loadFailed")}
        </p>
      )}
      {items?.length === 0 && open !== "new" && <p className="start-here">{say("noProducts")}</p>}
      {items && (open === "new" ? (
        <ItemForm item={null} today={today} categories={categories} onDone={done} onCancel={() => setOpen(null)} />
      ) : (
        <button className="primary big" data-tour="add-product" onClick={() => { setSaved(false); setOpen("new"); }}>
          {say("addProduct")}
        </button>
      ))}
      <ul className="events">{list(true).map(line)}</ul>
      {list(false).length > 0 && (
        <details>
          <summary>{say("notSold")}</summary>
          <ul className="events">{list(false).map(line)}</ul>
        </details>
      )}
    </Shell>
  );
}

function ItemForm({ item, today, categories, onDone, onCancel }: { item: CatalogueItem | null; today: string; categories: string[]; onDone: () => void; onCancel: () => void }) {
  const { say, t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<WordKey | null>(null);
  const [kind, setKind] = useState<"product" | "service">(item?.kind ?? "service");

  async function submit(form: FormData, active: boolean) {
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const price = text("price") ? readAmount(text("price")) : null;
    if (!text("name")) return setProblem("needItemName");
    if (price === null && (text("price") || !item)) return setProblem("f_badAmount");
    setBusy(true);
    const reply = await post("/api/products", {
      id: item?.id ?? null, name: text("name"), otherNames: text("otherNames") || null, kind, unit: text("unit"), category: text("category") || null, active,
      pricePaise: price, from: text("from") || today,
    });
    setBusy(false);
    if (reply?.ok) return onDone();
    setProblem(reply?.body.result === "exists" ? "itemExists" : "saveFailed");
  }

  return (
    <form
      className="card form"
      aria-label={say(item ? "edit" : "addProduct")}
      onSubmit={(event) => {
        event.preventDefault();
        const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        void submit(new FormData(event.currentTarget), button?.value !== "stop");
      }}
    >
      <fieldset className="chips pick" aria-label={say("whichKind")}>
        {(["service", "product"] as const).map((one) => (
          <button key={one} type="button" aria-pressed={kind === one} onClick={() => setKind(one)}>
            {say(one === "product" ? "aProduct" : "aService")}
          </button>
        ))}
      </fieldset>
      <label htmlFor="item-name">{say("itemName")}</label>
      <input id="item-name" name="name" maxLength={80} autoComplete="off" defaultValue={item?.name} />
      <div className="pair">
        <div>
          <label htmlFor="item-price">{say("itemPrice")}</label>
          <input id="item-price" name="price" inputMode="decimal" autoComplete="off" maxLength={14} defaultValue={inRupees(item?.pricePaise ?? null)} />
        </div>
        <div>
          <label htmlFor="item-unit">{say("itemUnit")}</label>
          <select id="item-unit" name="unit" defaultValue={item?.unit ?? "piece"}>
            {UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {say(`unit_${unit}`)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <label htmlFor="item-from">{say("priceSince")}</label>
      <input id="item-from" name="from" type="date" defaultValue={today} min={addDays(today, -3650)} max={addDays(today, 365)} />
      <p className="small">{say("priceSinceHelp")}</p>
      <label htmlFor="item-category">{say("itemCategory")}</label>
      <input id="item-category" name="category" list="item-categories" maxLength={40} autoComplete="off" defaultValue={item?.category ?? ""} />
      <datalist id="item-categories">
        {categories.map((one) => (
          <option key={one}>{one}</option>
        ))}
      </datalist>
      <label htmlFor="item-others">{say("itemOthers")}</label>
      <input id="item-others" name="otherNames" maxLength={200} autoComplete="off" defaultValue={item?.otherNames ?? ""} />
      {problem && (
        <p className="notice" role="alert">
          {say(problem)}
        </p>
      )}
      <div className="pair">
        <button className="primary" value="save" disabled={busy}>
          {busy ? t.working : say("save")}
        </button>
        <button type="button" disabled={busy} onClick={onCancel}>
          {t.cancel}
        </button>
      </div>
      {item?.active && (
        <button className="quiet" value="stop" disabled={busy}>
          {say("stopSelling")}
        </button>
      )}
    </form>
  );
}
