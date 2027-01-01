import "server-only";
import { addDays } from "./dates";
import { isVisitor } from "./public-demo";

/**
 * The sample's records lie in the past weeks, so "this month" or "this year" can be empty for a visitor on the
 * first days of one. Without chosen days a visitor sees the last 90.
 */
export async function sampleDays(query: Record<string, string | undefined>, today: string): Promise<Record<string, string | undefined>> {
  if (query.period || query.month || query.from || query.to || !(await isVisitor())) return query;
  return { from: addDays(today, -89), to: today };
}
