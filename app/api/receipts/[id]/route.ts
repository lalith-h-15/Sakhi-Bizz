import { chosenLanguage, fail, file, guarded } from "@/lib/api";
import { issueReceipt } from "@/lib/book";
import { receiptPdf } from "@/lib/files/make";
import { isId } from "@/lib/filters";

/** Gives a confirmed payment or refund its receipt number, once, and makes the PDF. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return guarded("receipt", 30, async () => {
    const { id } = await params;
    const receipt = isId(id) ? await issueReceipt(id) : null;
    if (receipt?.result !== "issued") return fail(receipt?.result ?? "not_found", receipt?.result === "reversed" ? 409 : 404);
    return file(await receiptPdf(receipt, await chosenLanguage()), "pdf", `sakhibiz-receipt-${receipt.number}`);
  });
}
