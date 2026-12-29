import { StatementImport } from "@/components/statement-import";
import { mustBeSignedIn } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function NewStatementPage() {
  await mustBeSignedIn();
  return <StatementImport />;
}
