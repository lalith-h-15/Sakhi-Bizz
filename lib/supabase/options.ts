import type { CookieOptionsWithName } from "@supabase/ssr";

/** Only the server talks to Supabase, so page scripts never need to read the session. */
export const cookieOptions: CookieOptionsWithName = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
};
