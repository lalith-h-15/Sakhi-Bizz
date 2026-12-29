import { file, fail } from "@/lib/api";
import { indiaToday } from "@/lib/dates";
import { SAMPLES } from "@/lib/samples";

/** Practice files with invented lines. They hold nobody's records, so nobody has to be signed in. */
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const make = Object.hasOwn(SAMPLES, name) ? SAMPLES[name] : undefined;
  return make ? file(make(indiaToday()), "csv", name.replace(/\.csv$/, "")) : fail("not_found", 404);
}
