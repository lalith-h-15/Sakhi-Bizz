"use client";

import { useActionState } from "react";
import { signIn, type SignInState } from "@/app/sign-in/actions";

const MESSAGE = {
  wrong: "That password did not work.",
  unavailable: "Sign-in is not working right now. Please try again.",
};

export function SignInForm() {
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, { error: null });
  return (
    <form action={action} className="stack">
      <label htmlFor="password">Demo password</label>
      <input id="password" name="password" type="password" autoComplete="current-password" required />
      {state.error && (
        <p className="notice" role="alert">
          {MESSAGE[state.error]}
        </p>
      )}
      <button className="primary" disabled={pending}>
        {pending ? "Opening…" : "Open"}
      </button>
    </form>
  );
}
