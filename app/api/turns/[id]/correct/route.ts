import { decide } from "@/lib/decide";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return decide("correct", params);
}
