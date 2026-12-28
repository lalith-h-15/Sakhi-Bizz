import type { BookCustomer } from "./ledger";

// Matching what she said to her own records. It reports every match and never picks one.

/** Words to compare: lower case, no punctuation, and without the marks people leave out when typing. */
export function words(text: string | null): string[] {
  return (text ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u093c\u0cbc\u200c\u200d]/g, "")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
}

/** True when every word she said is one that we know. */
function allKnown(said: string[], known: Set<string>): boolean {
  return said.length > 0 && said.every((word) => known.has(word));
}

/** Customers that fit the name in any of the spellings given. */
export function findCustomers(names: (string | null)[], book: BookCustomer[]): BookCustomer[] {
  const spellings = names.map(words);
  return book.filter((customer) => {
    const known = new Set([customer.name, customer.note, ...customer.aliases].flatMap(words));
    return spellings.some((said) => allKnown(said, known));
  });
}

const singular = (word: string) => (word.length > 3 ? word.replace(/s$/, "") : word);

/** Unpaid orders of this customer that fit the item. */
export function findOrders(item: string | null, customer: BookCustomer): BookCustomer["orders"] {
  const said = words(item).map(singular);
  return customer.orders.filter((order) => allKnown(said, new Set(words(order.item).map(singular))));
}

export const label = (customer: { name: string; note: string | null }) =>
  customer.note ? `${customer.name}, ${customer.note}` : customer.name;
