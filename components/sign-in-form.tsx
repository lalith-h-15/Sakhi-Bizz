"use client";

import Link from "next/link";
import { useActionState } from "react";
import { sendEmailOtp, signIn, verifyEmailOtp, type OtpState, type SignInState } from "@/app/sign-in/actions";
import { useLanguage } from "./language";
import { Languages } from "./shell";

export function SignInForm({ sample = false }: { sample?: boolean }) {
  const { say, t } = useLanguage();
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, { error: null });
  const [otpSendState, otpSendAction, otpSending] = useActionState<OtpState, FormData>(sendEmailOtp, { status: "idle" });
  const [otpVerifyState, otpVerifyAction, otpVerifying] = useActionState<OtpState, FormData>(verifyEmailOtp, { status: "idle" });
  const otpEmail = otpSendState.email ?? otpVerifyState.email ?? "";
  return (
    <>
      <p>{say("welcomeText")}</p>
      <Languages />
      {sample && <Link className="button" href="/today" prefetch={false}>{say("vs_look")}</Link>}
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
      <details className="stack form">
        <summary>{say("otpSummary")}</summary>
        <form action={otpSendAction} className="stack form">
          <label htmlFor="otp-email">{say("otpEmail")}</label>
          <input id="otp-email" name="email" type="email" autoComplete="email" required maxLength={200} defaultValue={otpEmail} />
          <button type="submit" disabled={otpSending}>
            {otpSending ? t.working : say("otpSend")}
          </button>
        </form>
        {otpSendState.status === "sent" && (
          <output className="small">
            {say("otpSent")}
          </output>
        )}
        {(otpSendState.status === "sent" || otpVerifyState.email) && (
          <form action={otpVerifyAction} className="stack form">
            <input type="hidden" name="email" value={otpEmail} />
            <label htmlFor="otp-code">{say("otpCode")}</label>
            <input id="otp-code" name="token" type="text" inputMode="numeric" autoComplete="one-time-code" required maxLength={16} />
            <button type="submit" className="primary" disabled={otpVerifying}>
              {otpVerifying ? t.working : say("otpVerify")}
            </button>
          </form>
        )}
        {(otpSendState.status === "wrong" || otpVerifyState.status === "wrong") && (
          <p className="notice" role="alert">
            {say("otpWrong")}
          </p>
        )}
        {(otpSendState.status === "unavailable" || otpVerifyState.status === "unavailable") && (
          <p className="notice" role="alert">
            {say("otpUnavailable")}
          </p>
        )}
      </details>
    </>
  );
}
