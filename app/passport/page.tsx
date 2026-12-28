import { PassportPage } from "@/components/passport";
import { myProfile, passport } from "@/lib/book";
import { indiaToday } from "@/lib/dates";
import { readRange } from "@/lib/filters";
import { mustBeSignedIn, orNull, readQuery, type Query } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function BusinessPassportPage({ searchParams }: { searchParams: Query }) {
  await mustBeSignedIn();
  const range = readRange(await readQuery(searchParams), "thisYear", indiaToday());
  const [summary, profile] = await Promise.all([orNull("the passport", passport(range.from, range.to)), orNull("the profile", myProfile())]);
  return <PassportPage range={range} passport={summary} profile={profile} />;
}
