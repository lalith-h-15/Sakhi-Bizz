"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useLanguage } from "./language";

const Practice = createContext(false);

/** Wraps all pages of an account whose records are made up. */
export const PracticeProvider = ({ practice, children }: { practice: boolean; children: ReactNode }) => <Practice value={practice}>{children}</Practice>;

export function PracticeBanner() {
  const { say } = useLanguage();
  return useContext(Practice) ? <p className="practice">{say("practiceBanner")}</p> : null;
}
