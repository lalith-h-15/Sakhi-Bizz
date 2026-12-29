"use client";

import Link from "next/link";
import { useState } from "react";
import type { PassportPayload, Verdict } from "@/lib/passport-doc";
import { post } from "@/lib/turn-client";
import { useLanguage } from "./language";
import { PassportView } from "./passport-view";
import { Languages } from "./shell";

type Result = { verdict: Verdict; payload: PassportPayload | null };

function Frame({ children }: { children: React.ReactNode }) {
  const { say } = useLanguage();
  return (
    <main className="screen verify">
      <p className="brand-large">SakhiBiz</p>
      <h1>{say("v_title")}</h1>
      <Languages />
      {children}
    </main>
  );
}
function Answer({ result }: { result: Result | null }) {
  const { say } = useLanguage();
  if (!result) return <p className="notice" role="alert">{say("v_down")}</p>;
  const good = result.verdict === "valid";
  return (
    <>
      <output className="card verdict" data-good={good}>
        <strong className="ask">{good ? "✓" : "✕"} {say(`v_${result.verdict}`)}</strong>
        <span>{say(`v_${result.verdict}Help`)}</span>
      </output>
      {result.payload && <PassportView payload={result.payload} />}
      <p className="small">{say("v_meaning")}</p>
    </>
  );
}

export function VerifyResult({ result }: { result: Result | null }) {
  const { say } = useLanguage();
  return (
    <Frame>
      <Answer result={result} />
      <Link className="button" href="/verify" prefetch={false}>{say("v_checkFile")}</Link>
    </Frame>
  );
}

export function VerifyFile() {
  const { say, t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null | undefined>();
  async function check(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    let answer: Result | null = { verdict: "unreadable", payload: null };
    if (file.size <= 140_000) {
      try {
        const reply = await post("/api/verify", JSON.parse(await file.text()) as object);
        answer = reply?.ok ? (reply.body as unknown as Result) : null;
      } catch {
        // Not JSON at all.
      }
    }
    setBusy(false);
    setResult(answer);
  }
  return (
    <Frame>
      <p>{say("v_intro")}</p>
      <label className="button file primary" data-busy={busy}>
        {busy ? t.working : say("v_choose")}
        <input type="file" accept="application/json,.json" disabled={busy} onChange={(change) => { void check(change.target.files?.[0]); change.target.value = ""; }} />
      </label>
      {result !== undefined && <Answer result={result} />}
    </Frame>
  );
}
