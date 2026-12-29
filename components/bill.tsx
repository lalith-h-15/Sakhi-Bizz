"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { addDays } from "@/lib/dates";
import { CATEGORIES, METHODS, type Category } from "@/lib/events";
import { formatRupees } from "@/lib/money";
import { inRupees, readAmount } from "@/lib/read-amount";
import type { ReadBill } from "@/lib/receipt-reader";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { post } from "@/lib/turn-client";
import type { WordKey } from "@/lib/words";
import { useLanguage } from "./language";
import { Shell } from "./shell";

type Photo = { url: string; base64: string; isPicture: boolean };
const asBase64 = async (blob: Blob) => {
  let text = "";
  for (const byte of new Uint8Array(await blob.arrayBuffer())) text += String.fromCharCode(byte);
  return btoa(text);
};

/** A bill: take a photo, let it be read or fill it in, check, save. The photo stays with the expense as its proof. */
export function Bill({ today }: { today: string }) {
  const { language, say, t } = useLanguage();
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [found, setFound] = useState<ReadBill | null>(null);
  const [filling, setFilling] = useState(false);
  const [busy, setBusy] = useState<"read" | "save" | null>(null);
  const [problem, setProblem] = useState<WordKey | null>(null);
  const [saved, setSaved] = useState<{ turnId: string; amountPaise: number } | null>(null);
  // The same number for every try, so a lost answer never saves the bill twice.
  const id = useRef<string | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setProblem(null);
    setFilling(false);
    setFound(null);
    const small = await shrinkPhoto(file);
    if (!small) return setProblem("proofFailed");
    id.current = crypto.randomUUID();
    setPhoto({ url: URL.createObjectURL(small), base64: await asBase64(small), isPicture: small.type.startsWith("image/") });
  }
  async function read() {
    if (!photo) return;
    setBusy("read");
    setProblem(null);
    const reply = await post("/api/bill", { action: "read", file: photo.base64 });
    setBusy(null);
    const bill = reply?.ok ? (reply.body.bill as ReadBill | null) : null;
    setFound(bill);
    setFilling(true);
    if (!bill || (bill.amountPaise === null && !bill.item)) setProblem(!reply ? "noAnswer" : reply.ok ? "billUnread" : "billNotNow");
  }
  async function save(form: FormData) {
    if (!photo) return;
    const amountPaise = readAmount(String(form.get("amount")));
    const category = String(form.get("category")) as Category;
    const item = String(form.get("item")).trim();
    if (amountPaise === null) return setProblem("f_badAmount");
    if (category === "other" && !item) return setProblem("q_item");
    if (!form.get("on")) return setProblem("q_day");
    setBusy("save");
    setProblem(null);
    const reply = await post("/api/bill", { action: "save", file: photo.base64, id: id.current, language, amountPaise, on: form.get("on"), item: item || null, category, method: form.get("method") || null });
    setBusy(null);
    if (reply?.ok) setSaved({ turnId: String(reply.body.turnId), amountPaise });
    else setProblem(reply ? "saveFailed" : "saveUnsure");
  }

  if (saved) {
    return (
      <Shell page="bill" title={say("billTitle")}>
        <section className="card saved">
          <h2>✓ {say("billSaved")}</h2>
          <p className="amount">{formatRupees(saved.amountPaise)}</p>
          <Link className="button primary" href={`/history/${saved.turnId}`} prefetch={false}>
            {say("details")}
          </Link>
        </section>
        <button onClick={() => { setSaved(null); setPhoto(null); setFilling(false); setFound(null); }}>{say("anotherBill")}</button>
      </Shell>
    );
  }
  return (
    <Shell page="bill" title={say("billTitle")}>
      <p>{say("billIntro")}</p>
      <label className="button file primary" data-busy={busy !== null}>
        {say(photo ? "otherPhoto" : "takePhoto")}
        <input type="file" accept="image/jpeg,image/png,application/pdf" disabled={busy !== null} onChange={(change) => { void pick(change.target.files?.[0]); change.target.value = ""; }} />
      </label>
      {/* Her own picture, only on this phone until she decides. */}
      {/* oxlint-disable-next-line next/no-img-element */}
      {photo?.isPicture && <img className="bill-photo" src={photo.url} alt={say("yourBill")} />}
      {photo && !photo.isPicture && <p className="card">PDF ✓</p>}
      {photo && !filling && (
        <section className="stack">
          <button className="primary big" disabled={busy !== null} onClick={() => void read()}>
            {busy === "read" ? t.working : say("readBill")}
          </button>
          <p className="small">{say("readBillNote")}</p>
          <button disabled={busy !== null} onClick={() => setFilling(true)}>
            {say("fillMyself")}
          </button>
        </section>
      )}
      {problem && (
        <p className="notice" role="alert">
          {say(problem)}
        </p>
      )}
      {photo && filling && (
        <form
          key={JSON.stringify(found)}
          className="card form"
          onSubmit={(event) => {
            event.preventDefault();
            void save(new FormData(event.currentTarget));
          }}
        >
          {found && <p className="ask">{say("checkBill")}</p>}
          <label htmlFor="bill-amount">{say("f_amount")}</label>
          <input id="bill-amount" name="amount" inputMode="decimal" autoComplete="off" maxLength={14} defaultValue={inRupees(found?.amountPaise ?? null)} />
          <label htmlFor="bill-category">{say("f_category")}</label>
          <select id="bill-category" name="category" defaultValue={found?.category ?? "materials"}>
            {CATEGORIES.map((one) => (
              <option key={one} value={one}>
                {say(`cat_${one}`)}
              </option>
            ))}
          </select>
          <label htmlFor="bill-item">{say("f_item")}</label>
          <input id="bill-item" name="item" maxLength={80} autoComplete="off" defaultValue={found?.item ?? ""} />
          <label htmlFor="bill-method">{say("f_method")}</label>
          <select id="bill-method" name="method" defaultValue="">
            <option value="">{say("f_notSaid")}</option>
            {METHODS.map((one) => (
              <option key={one} value={one}>
                {say(`method_${one}`)}
              </option>
            ))}
          </select>
          <label htmlFor="bill-on">{say("f_date")}</label>
          {/* Without a clear date on the bill she is asked, instead of today being taken in silence. */}
          <input id="bill-on" name="on" type="date" max={today} min={addDays(today, -3650)} defaultValue={found ? (found.on ?? "") : today} />
          <button className="primary big" disabled={busy !== null}>
            {busy === "save" ? t.working : say("saveBill")}
          </button>
        </form>
      )}
    </Shell>
  );
}
