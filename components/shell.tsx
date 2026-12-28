"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { LANGUAGE_NAME, LANGUAGES } from "@/lib/languages";
import { Icon, type IconName } from "./icons";
import { useLanguage } from "./language";

export type Page = "talk" | "today" | "customers" | "history" | "reports" | "passport" | "settings";

/** The frame of every signed-in page. The pages she needs most stay under her thumb. */
export function Shell({ page, title, disabled, children }: { page: Page; title?: string; disabled?: boolean; children: ReactNode }) {
  const { t, say } = useLanguage();
  const tabs: { page: Page; href: string; icon: IconName; label: string }[] = [
    { page: "talk", href: "/", icon: "mic", label: t.talk },
    { page: "today", href: "/today", icon: "sun", label: t.today },
    { page: "customers", href: "/customers", icon: "people", label: say("customers") },
    { page: "history", href: "/history", icon: "book", label: say("history") },
    { page: "reports", href: "/reports", icon: "chart", label: say("reports") },
  ];
  return (
    <>
      <header className="top">
        <div className="top-row">
          <Link href="/" prefetch={false} className="brand">
            SakhiBiz
          </Link>
          <Link href="/passport" prefetch={false} className="top-link" aria-label={say("passport")} aria-current={page === "passport" ? "page" : undefined}>
            <Icon name="passport" />
          </Link>
          <Link href="/settings" prefetch={false} className="top-link" aria-label={say("settings")} aria-current={page === "settings" ? "page" : undefined}>
            <Icon name="gear" />
          </Link>
        </div>
        <Languages disabled={disabled} />
      </header>
      <main className="screen">
        {title && <h1>{title}</h1>}
        {children}
      </main>
      <nav className="tabs" aria-label={say("menu")}>
        {tabs.map((tab) => (
          <Link key={tab.page} href={tab.href} prefetch={false} aria-current={page === tab.page ? "page" : undefined}>
            <Icon name={tab.icon} />
            <span>{tab.label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}

export function Languages({ disabled }: { disabled?: boolean }) {
  const { language, choose, say } = useLanguage();
  return (
    <fieldset className="languages" aria-label={say("language")}>
      {LANGUAGES.map((code) => (
        <button key={code} type="button" lang={code} aria-pressed={code === language} disabled={disabled} onClick={() => choose(code)}>
          {LANGUAGE_NAME[code]}
        </button>
      ))}
    </fieldset>
  );
}
