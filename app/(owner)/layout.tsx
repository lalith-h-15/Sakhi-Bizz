import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { PracticeProvider } from "@/components/practice";
import { mustBeSignedIn, orNull } from "@/lib/page";
import { myRole } from "@/lib/records";

export const dynamic = "force-dynamic";

/** The entrepreneur's side. A group reviewer has an account of their own and sees the other side. */
export default async function OwnerLayout({ children }: { children: ReactNode }) {
  await mustBeSignedIn();
  const role = await orNull("the account", myRole());
  if (role?.reviewer) redirect("/review");
  return <PracticeProvider practice={role?.practice ?? false}>{children}</PracticeProvider>;
}
