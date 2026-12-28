import { decide } from "@/lib/decide";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return decide("confirm", params, request);
}
