"use client";

import { useActionState } from "react";
import { signIn, type SignInState } from "@/app/sign-in/actions";
import { useLanguage } from "./language";
import { Languages } from "./shell";

export function SignInForm() {
  const { say, t } = useLanguage();
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, { error: null });
  return (
    <>
      <p>{say("welcomeText")}</p>
      <Languages />
      <form action={action} className="stack form">
        <p className="small">{say("demoHint")}</p>
        <details>
          <summary>{say("ownAccount")}</summary>
          <label htmlFor="email">{say("email")}</label>
          <input id="email" name="email" type="email" autoComplete="username" maxLength={200} />
        </details>
        <label htmlFor="password">{say("password")}</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required maxLength={200} />
        {state.error && (
          <p className="notice" role="alert">
            {say(state.error === "wrong" ? "signInWrong" : "signInDown")}
          </p>
        )}
        <button className="primary big" disabled={pending}>
          {pending ? t.working : say("signIn")}
        </button>
      </form>
    </>
  );
}
