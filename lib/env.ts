import "server-only";

const NAMES = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "DEMO_EMAIL", "SARVAM_API_KEY", "GEMINI_API_KEY"] as const;
type Name = (typeof NAMES)[number];

/** Names only, never values, so this is safe to show on the sign-in page. */
export function missingSettings(): Name[] {
  return NAMES.filter((name) => !process.env[name]?.trim());
}

export function env(name: Name): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing setting: ${name}`);
  return value;
}
