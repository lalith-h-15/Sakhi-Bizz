import { PassportPage } from "@/components/passport";
import { publicAddress } from "@/lib/api";
import { myProfile, passport } from "@/lib/book";
import { addDays, indiaToday } from "@/lib/dates";
import { SECTIONS } from "@/lib/passport-doc";
import { readRange } from "@/lib/filters";
import { sampleDays } from "@/lib/sample-days";
import { mustBeSignedIn, orNull, readQuery, type Query } from "@/lib/page";
import { canSign, makePayload, readPayload } from "@/lib/passport-sign";
import { analytics, myPassports } from "@/lib/records";
import { isVisitor } from "@/lib/public-demo";

export const dynamic = "force-dynamic";

export default async function BusinessPassportPage({ searchParams }: { searchParams: Query }) {
  await mustBeSignedIn();
  const range = readRange(await sampleDays(await readQuery(searchParams), indiaToday()), "thisYear", indiaToday());
  const [summary, profile, made, address] = await Promise.all([
    orNull("the passport", passport(range.from, range.to)), orNull("the profile", myProfile()), orNull("the passports", myPassports()), publicAddress(),
  ]);
  // A visitor cannot make a passport, so they see what one would say. It is not stored and cannot be checked.
  let sample = null;
  if (summary && profile && summary.report.entryCount > 0 && canSign() && (await isVisitor())) {
    const figures = await orNull("the analysis", analytics(range.from, range.to));
    if (figures) sample = makePayload({ id: "00000000-0000-4000-8000-000000000000", passport: summary, analytics: figures, profile, purpose: "other", sections: [...SECTIONS], expiresOn: addDays(indiaToday(), 30) });
  }
  const list = made?.map(({ payload, signature: _signature, keyId: _keyId, ...one }) => ({ ...one, address: `${address}/verify/${one.id}`, payload: readPayload(payload) })) ?? null;
  return <PassportPage range={range} passport={summary} profile={profile} made={list} canSign={canSign()} today={indiaToday()} sample={sample} />;
}
