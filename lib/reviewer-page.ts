import "server-only";
import { redirect } from "next/navigation";
import { mustBeSignedIn } from "./page";
import { myRole } from "./records";

/** Every page of the reviewer's side starts with this. The database checks the same again for each record. */
export async function mustBeReviewer(): Promise<{ name: string; group: string; code: string }> {
  await mustBeSignedIn();
  const { reviewer } = await myRole();
  if (!reviewer) redirect("/");
  return reviewer;
}
