import { SignInForm } from "@/components/sign-in-form";
import { missingSettings } from "@/lib/env";
import { publicDemoOn } from "@/lib/public-demo";

export const dynamic = "force-dynamic";

export default function SignInPage() {
  const missing = missingSettings();
  return (
    <main className="screen centred">
      <h1>SakhiBiz</h1>
      {missing.length > 0 ? (
        <p className="notice" role="alert">
          Add these settings where the app is hosted, then deploy again: {missing.join(", ")}
        </p>
      ) : (
        <SignInForm sample={publicDemoOn()} />
      )}
    </main>
  );
}
