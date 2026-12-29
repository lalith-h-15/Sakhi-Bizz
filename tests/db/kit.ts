import type pg from "pg";
import { expect } from "vitest";
import { asUser, rpc } from "./postgres.mjs";
export const BLANK = { amountPaise: null, item: null, customerId: null, newCustomer: null, newKey: null, aliases: [], remember: null, orderId: null, forItem: null, restAsAdvance: false, dueOn: null, method: null, category: null };
export type P = Record<string, unknown>;
export const uid = () => crypto.randomUUID();
export const kit = (pool: pg.Pool) => {
  const call = (user: string | null, name: string, args?: P) => asUser(pool, user, (c) => rpc(c, name, args));
  const post = async (user: string, posts: P[]) => {
    const list = posts.map((p) => ({ id: (p.id as string) ?? uid(), said: "", inputKind: "typed", event: {}, picks: {}, forItem: null, post: { ...BLANK, ...p, id: undefined } }));
    const b = await call(user, "save_batch", { p_batch_id: null, p_version: null, p_language: "en", p_items: list });
    expect(b.result).toBe("saved");
    const r = await call(user, "confirm_batch", { p_batch_id: b.id, p_version: b.version, p_item_ids: list.map((i) => i.id) });
    if (r.result !== "saved") await call(user, "save_batch", { p_batch_id: b.id, p_version: b.version, p_language: "en", p_items: [] });
    return r;
  };
  const undo = async (user: string, turn: string) => {
    const e = await call(user, "saved_entry", { p_turn_id: turn });
    return call(user, "reverse_turn", { p_turn_id: turn, p_reason: "mistake", p_balance_paise: e.balanceBeforePaise, p_advance_paise: e.advanceBeforePaise });
  };
  return { call, post, undo };
};

/** The names of all amounts and counts in a report that are below zero or not whole. */
export const sound = (value: unknown, name = ""): string[] =>
  typeof value === "number" ? (Number.isSafeInteger(value) && value >= 0 ? [] : [name])
    : value && typeof value === "object" ? Object.entries(value).flatMap(([key, one]) => sound(one, `${name}.${key}`)) : [];
