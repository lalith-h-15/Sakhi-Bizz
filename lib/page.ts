import "server-only";
import { redirect } from "next/navigation";
import { missingSettings } from "./env";
import { currentUserId } from "./supabase/server";
import { isVisitor } from "./public-demo";

/** Every page with records starts with this. */
export async function mustBeSignedIn(): Promise<void> {
  if (missingSettings().length > 0) redirect("/sign-in");
  // A visitor of the public sample may open the pages. Everything they can do there is reading.
  if (!(await currentUserId()) && !(await isVisitor())) redirect("/sign-in");
}

/** Null when the records could not be read. The page then says so instead of showing an empty book. */
export function orNull<T>(what: string, records: Promise<T>): Promise<T | null> {
  return records.catch((error: unknown) => {
    console.error(`Could not read ${what}`, { name: error instanceof Error ? error.name : "unknown" });
    return null;
  });
}

export type Query = Promise<Record<string, string | string[] | undefined>>;
/** Only the first value of each, and only short ones. */
export async function readQuery(query: Query): Promise<Record<string, string | undefined>> {
  return Object.fromEntries(Object.entries(await query).map(([key, value]) => [key, (Array.isArray(value) ? value[0] : value)?.slice(0, 100)]));
}
