/** The parts of a customer and an order that names are compared with. */
type Named = { name: string; note: string | null; aliases: string[] };
type WithOrders<O extends { item: string }> = { orders: O[] };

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
export function findCustomers<C extends Named>(names: (string | null)[], book: C[]): C[] {
  const spellings = names.map(words);
  return book.filter((customer) => {
    const known = new Set([customer.name, customer.note, ...customer.aliases].flatMap(words));
    return spellings.some((said) => allKnown(said, known));
  });
}

const singular = (word: string) => (word.length > 3 ? word.replace(/s$/, "") : word);

/** Unpaid orders of this customer that fit the item. */
export function findOrders<O extends { item: string }>(item: string | null, customer: WithOrders<O>): O[] {
  const said = words(item).map(singular);
  return customer.orders.filter((order) => allKnown(said, new Set(words(order.item).map(singular))));
}

export const label = (customer: { name: string; note: string | null }) =>
  customer.note ? `${customer.name}, ${customer.note}` : customer.name;

/** A name in English letters without the spellings that differ from person to person: Lakshmi and Laxmi, Fatima and Fathima. */
function sound(name: string): string {
  const pairs: [RegExp, string][] = [
    [/ksh/g, "x"], [/sh/g, "s"], [/ph/g, "f"], [/([tdbgkcj])h/g, "$1"], [/ee/g, "i"], [/oo/g, "u"], [/w/g, "v"], [/y/g, "i"], [/z/g, "j"], [/q/g, "k"], [/(.)\1+/g, "$1"], [/h$/g, ""],
  ];
  return pairs.reduce((text, [from, to]) => text.replace(from, to), words(name).join("").replace(/[^a-z]/g, ""));
}

function oneLetterApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}

/** True when two names may be the same person written differently. It is only ever a reason to ask, never to merge. */
export function soundsAlike(a: string, b: string): boolean {
  const [x, y] = [sound(a), sound(b)];
  if (x.length < 3 || y.length < 3) return false;
  return x === y || (Math.min(x.length, y.length) >= 5 && oneLetterApart(x, y));
}
