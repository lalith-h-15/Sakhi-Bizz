import { PassportPage } from "@/components/passport";
import { publicAddress } from "@/lib/api";
import { myProfile, passport } from "@/lib/book";
import { indiaToday } from "@/lib/dates";
import { readRange } from "@/lib/filters";
import { mustBeSignedIn, orNull, readQuery, type Query } from "@/lib/page";
import { canSign, readPayload } from "@/lib/passport-sign";
import { myPassports } from "@/lib/records";

export const dynamic = "force-dynamic";

export default async function BusinessPassportPage({ searchParams }: { searchParams: Query }) {
  await mustBeSignedIn();
  const range = readRange(await readQuery(searchParams), "thisYear", indiaToday());
  const [summary, profile, made, address] = await Promise.all([
    orNull("the passport", passport(range.from, range.to)), orNull("the profile", myProfile()), orNull("the passports", myPassports()), publicAddress(),
  ]);
  const list = made?.map(({ payload, signature: _signature, keyId: _keyId, ...one }) => ({ ...one, address: `${address}/verify/${one.id}`, payload: readPayload(payload) })) ?? null;
  return <PassportPage range={range} passport={summary} profile={profile} made={list} canSign={canSign()} today={indiaToday()} />;
}
