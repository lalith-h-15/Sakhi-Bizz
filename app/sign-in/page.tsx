import { SignInForm } from "@/components/sign-in-form";
import { missingSettings } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function SignInPage() {
  const missing = missingSettings();
  return (
    <main className="screen centred">
      <h1>SakhiBiz</h1>
      {missing.length > 0 ? (
        <p className="notice" role="alert">
          Add these settings in Vercel, then redeploy: {missing.join(", ")}
        </p>
      ) : (
        <SignInForm />
      )}
    </main>
  );
}
