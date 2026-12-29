import { z } from "zod";
import { fail, guarded, readJson } from "@/lib/api";
import { CATEGORIES } from "@/lib/events";
import { isId } from "@/lib/filters";
import { LANGUAGES } from "@/lib/languages";
import { MAX_PAISE } from "@/lib/money";
import { decideRow, matchContext } from "@/lib/records";
import { removePrivateNumbers } from "@/lib/redact";
import { fromForm, fromSuggestion } from "@/lib/row-choice";

const text = z.string().trim().max(80).transform((value) => removePrivateNumbers(value) || null).nullable();
const id = z.uuid().nullable();
const base = { language: z.enum(LANGUAGES) };
const schema = z.discriminatedUnion("do", [
  z.strictObject({ ...base, do: z.literal("set"), state: z.enum(["open", "later", "unknown", "personal", "household", "excluded"]) }),
  z.strictObject({ ...base, do: z.literal("reject"), key: z.string().max(60) }),
  z.strictObject({ ...base, do: z.literal("accept"), key: z.string().max(60), rest: z.boolean(), customerId: id, newName: text }),
  z.strictObject({
    ...base, do: z.literal("record"), kind: z.enum(["sale", "order_payment", "advance", "income", "expense", "refund"]), customerId: id, newName: text, orderId: id, item: text, listedId: id,
    quantityMilli: z.number().int().min(1).max(100_000_000).nullable(), pricePaise: z.number().int().min(1).max(MAX_PAISE).nullable(), category: z.enum(CATEGORIES).nullable(), rest: z.boolean(),
  }),
]);

/** What she decided about one movement of money. Without her tap a row never becomes part of the business. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return guarded("statement-row", 120, async () => {
    const { id: rowId } = await params;
    const wish = schema.safeParse(await readJson(request)).data;
    if (!isId(rowId) || !wish) return fail("bad_input", 400);
    const answer = (reply: Awaited<ReturnType<typeof decideRow>>) => Response.json(reply, { status: ["done", "already"].includes(reply.result) ? 200 : reply.result === "not_found" ? 404 : 409 });
    if (wish.do === "set") return answer(await decideRow(rowId, { do: "set", state: wish.state }));
    if (wish.do === "reject") return answer(await decideRow(rowId, { do: "reject", target: wish.key }));

    const context = await matchContext(rowId);
    if (!context) return fail("not_found", 404);
    const newId = () => crypto.randomUUID();
    const built = wish.do === "accept" ? fromSuggestion(wish.key, wish.rest, wish, context, newId) : fromForm(wish, context, newId);
    if ("problem" in built) return Response.json({ result: "problem", problem: built.problem }, { status: 409 });
    return answer(await decideRow(rowId, "link" in built ? { do: "link", turnId: built.link } : { do: "record", language: wish.language, items: built.items }));
  });
}
