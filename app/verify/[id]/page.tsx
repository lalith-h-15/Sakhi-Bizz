import type { Metadata } from "next";
import { VerifyResult } from "@/components/verify";
import { tooManyVisitors } from "@/lib/api";
import { isId } from "@/lib/filters";
import { orNull } from "@/lib/page";
import { judgeStored } from "@/lib/passport-sign";
import { passportCheck } from "@/lib/records";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "SakhiBiz", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** What the code on a passport opens. Signature, content and state are checked here every time, and nobody has to sign in. */
export default async function VerifyOnePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (await tooManyVisitors("verify")) return <VerifyResult result={null} />;
  const result = isId(id) ? await orNull("the passport check", passportCheck(id).then((stored) => judgeStored(id.toLowerCase(), stored))) : ({ verdict: "unknown", payload: null } as const);
  return <VerifyResult result={result} />;
}
