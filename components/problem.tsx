"use client";

import Link from "next/link";
import { useLanguage } from "./language";

export function Problem({ kind, onRetry }: { kind: "notFound" | "loadFailed"; onRetry?: () => void }) {
  const { say, t } = useLanguage();
  return (
    <main className="screen centred">
      <h1>SakhiBiz</h1>
      <p className="notice" role="alert">
        {say(kind)}
      </p>
      {onRetry && (
        <button className="primary" onClick={onRetry}>
          {say("tryAgain")}
        </button>
      )}
      <Link className="button" href="/" prefetch={false}>
        {t.talk}
      </Link>
    </main>
  );
}
