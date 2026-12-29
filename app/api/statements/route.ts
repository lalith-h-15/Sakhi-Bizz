import { createHash } from "node:crypto";
import { z } from "zod";
import { fail, guarded, readJson } from "@/lib/api";
import { indiaToday } from "@/lib/dates";
import { importStatement, knownRows } from "@/lib/records";
import { removePrivateNumbers } from "@/lib/redact";
import { FIELDS, MAX_STATEMENT_BYTES, readStatement, readText } from "@/lib/statement";

const column = z.number().int().min(0).max(200);
const schema = z.strictObject({
  action: z.enum(["preview", "import"]),
  source: z.enum(["bank", "upi"]),
  name: z.string().trim().min(1).max(200).transform((value) => removePrivateNumbers(value).slice(0, 120)),
  file: z.base64(),
  mapping: z.strictObject(Object.fromEntries(FIELDS.map((field) => [field, column.optional()])) as Record<(typeof FIELDS)[number], z.ZodOptional<typeof column>>).nullable(),
  dateOrder: z.enum(["dmy", "mdy"]).nullable(),
  /** She ticked that this is her own statement and may be read here. */
  agreed: z.boolean(),
});
const SHOWN = 60;

/**
 * Reads a statement file. "preview" saves nothing. "import" reads the same file again on the server and keeps its rows,
 * so what is saved never depends on figures the browser sends. The file itself is not kept.
 */
export async function POST(request: Request) {
  return guarded("statements", 20, async () => {
    const parsed = schema.safeParse(await readJson(request, Math.ceil(MAX_STATEMENT_BYTES * 1.4) + 4_000));
    if (!parsed.success) return fail("too_big_or_wrong", 400);
    const { action, source, name, mapping, dateOrder, agreed } = parsed.data;
    const bytes = Buffer.from(parsed.data.file, "base64");
    const text = readText(bytes);
    const statement = "problem" in text ? text : readStatement(text.text, { mapping: mapping ?? undefined, dateOrder, today: indiaToday() });
    if ("problem" in statement) return Response.json({ state: "problem", problem: statement.problem }, { status: 422 });

    const { rows, skipped, needs } = statement;
    if (action === "import") {
      if (!agreed) return fail("no_consent", 400);
      if (needs.length > 0 || rows.length === 0) return fail("bad_input", 400);
      const hash = createHash("sha256").update(bytes).digest("hex");
      const reply = await importStatement({ source, name, hash, mapping: Object.fromEntries(Object.entries(statement.mapping).map(([field, at]) => [field, statement.headers[at] ?? ""])) },
        rows.map(({ twin: _twin, ...row }) => row), skipped, agreed);
      return reply.result === "imported" ? Response.json({ state: "imported", ...reply, skipped: skipped.length }) : fail(reply.result, 400);
    }

    const known = new Set(await knownRows(rows.map(({ fingerprint }) => fingerprint)));
    const total = (direction: "in" | "out") => rows.filter((row) => row.direction === direction);
    const sum = (direction: "in" | "out") => total(direction).reduce((all, row) => all + row.amountPaise, 0);
    return Response.json({
      state: "preview", headers: statement.headers, sample: statement.sample, mapping: statement.mapping, needs, dateOrder: statement.dateOrder,
      counts: { rows: rows.length, in: total("in").length, out: total("out").length, inPaise: sum("in"), outPaise: sum("out"), known: known.size },
      rows: rows.slice(0, SHOWN).map(({ fingerprint, ...row }) => ({ ...row, known: known.has(fingerprint) })),
      skipped: skipped.slice(0, 200),
    });
  });
}
