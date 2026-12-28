"use client";

import { useState } from "react";
import type { WordKey } from "@/lib/words";
import { Icon } from "./icons";
import { useLanguage } from "./language";

type Made = { url: string; file: File };

async function fetchFile(address: string, method: "GET" | "POST"): Promise<File | null> {
  try {
    const response = await fetch(address, { method, signal: AbortSignal.timeout(60_000) });
    if (!response.ok) return null;
    const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "sakhibiz";
    const body = await response.blob();
    return new File([body], name, { type: body.type });
  } catch {
    return null;
  }
}

function keep({ url, file }: Made) {
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
}

/** Makes a file on the server and saves it on the phone. After that it can be shared, for example on WhatsApp. */
export function Download({ address, method = "GET", label, disabled, primary }: { address: string; method?: "GET" | "POST"; label: WordKey; disabled?: boolean; primary?: boolean }) {
  const { say } = useLanguage();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const [made, setMade] = useState<Made | null>(null);

  async function start() {
    if (state === "busy") return;
    setState("busy");
    const file = await fetchFile(address, method);
    if (!file) return setState("failed");
    if (made) URL.revokeObjectURL(made.url);
    const next = { url: URL.createObjectURL(file), file };
    setMade(next);
    keep(next);
    setState("idle");
  }
  const canShare = made !== null && typeof navigator.canShare === "function" && navigator.canShare({ files: [made.file] });

  return (
    <div className="stack">
      <button className={primary ? "primary with-icon" : "with-icon"} disabled={disabled || state === "busy"} onClick={start}>
        <Icon name="down" /> {state === "busy" ? say("downloading") : say(label)}
      </button>
      {canShare && !disabled && (
        <button
          onClick={() => {
            // She can close the phone's share window. That is not an error.
            navigator.share({ files: [made.file] }).catch(() => {});
          }}
        >
          {say("share")}
        </button>
      )}
      {state === "failed" && (
        <p className="notice" role="alert">
          {say("downloadFailed")}
        </p>
      )}
    </div>
  );
}
