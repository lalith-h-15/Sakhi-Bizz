import { takeBack } from "@/lib/decide";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return takeBack(params, request);
}
