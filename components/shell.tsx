"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { signOut } from "@/app/sign-in/actions";
import { LANGUAGE_NAME, LANGUAGES } from "@/lib/languages";
import { Icon, type IconName } from "./icons";
import { useLanguage } from "./language";
import { PracticeBanner } from "./practice";
import { Tour } from "./tour";
import { useVisitor, VisitorBanner } from "./visitor";

const MORE = ["more", "talk", "products", "bill", "reports", "passport", "share", "activity", "settings"] as const;
export type Page = "today" | "customers" | "history" | "statements" | (typeof MORE)[number];

/** The frame of every signed-in page. Workflow-first bottom navigation keeps core actions under her thumb. */
export function Shell({ page, title, disabled, children }: { page: Page; title?: string; disabled?: boolean; children: ReactNode }) {
  const { t, say } = useLanguage();
  const visitor = useVisitor();
  const tabs: { page: Page; href: string; icon: IconName; label: string }[] = [
    { page: "today", href: "/today", icon: "sun", label: say("navHome") },
    { page: "customers", href: "/customers", icon: "people", label: say("customers") },
    { page: "history", href: "/history", icon: "book", label: say("navOrders") },
    { page: "statements", href: "/statements", icon: "match", label: say("navMoney") },
    { page: "more", href: "/more", icon: "grid", label: say("navBusiness") },
  ];
  const tabOf: Page = MORE.some((one) => one === page) ? "more" : page;
  return (
    <>
      <header className="top">
        <div className="top-row">
          <Link href={visitor ? "/today" : "/"} prefetch={false} className="brand">
            SakhiBiz
          </Link>
          <Link href={visitor ? "/?talk=1" : "/"} prefetch={false} className="top-link" aria-label={t.talk} aria-current={page === "talk" ? "page" : undefined}>
            <Icon name="mic" />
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
        {visitor ? <VisitorBanner /> : <PracticeBanner />}
        <Tour />
        {title && <h1>{title}</h1>}
        {children}
      </main>
      <nav className="tabs" aria-label={say("menu")}>
        {tabs.map((tab) => (
          <Link key={tab.page} href={tab.href} prefetch={false} aria-current={tabOf === tab.page ? "page" : undefined}>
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

/** The frame for a group reviewer. It has none of her pages, and she has none of these. */
export function ReviewShell({ title, reviewer, children }: { title: string; reviewer: { name: string; group: string }; children: ReactNode }) {
  const { say } = useLanguage();
  return (
    <>
      <header className="top reviewer">
        <div className="top-row">
          <Link href="/review" prefetch={false} className="brand">
            SakhiBiz <span className="small">{say("rv_side")}</span>
          </Link>
          <form action={signOut}>
            <button className="top-button">{say("signOut")}</button>
          </form>
        </div>
        <Languages />
      </header>
      <main className="screen review-screen">
        <p className="small">
          {reviewer.name}, {reviewer.group}
        </p>
        <h1>{title}</h1>
        {children}
      </main>
    </>
  );
}
