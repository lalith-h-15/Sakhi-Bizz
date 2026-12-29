import { Products } from "@/components/products";
import { indiaToday } from "@/lib/dates";
import { mustBeSignedIn, orNull } from "@/lib/page";
import { catalogue } from "@/lib/records";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  await mustBeSignedIn();
  return <Products items={await orNull("the price list", catalogue())} today={indiaToday()} />;
}
