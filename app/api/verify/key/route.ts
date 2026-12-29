import { openToAll } from "@/lib/api";
import { publicKeys } from "@/lib/passport-sign";

export const dynamic = "force-dynamic";

/** The public keys, so that a signature can also be checked without this app. */
export async function GET() {
  return openToAll("verify-key", async () => Response.json({ keys: publicKeys() }));
}
