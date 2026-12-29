import { Assist } from "@/components/assist";
import { batchContext } from "@/lib/book";
import { mustBeSignedIn, orNull } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function AssistPage() {
  await mustBeSignedIn();
  const context = await orNull("the records", batchContext());
  return (
    <Assist
      records={context && {
        today: context.today, batch: context.batch && { id: context.batch.id, version: context.batch.version }, customers: context.customers.map(({ id, name, note }) => ({ id, name, note })),
        items: (context.catalogue ?? []).map(({ id, name, unit, prices }) => ({ id, name, unit, pricePaise: prices.find(({ from }) => from <= context.today)?.paise ?? null })),
      }}
    />
  );
}
