import { toAsciiDigits } from './digits';
import type { Poisha } from './money';

const MAX_TAKA_DIGITS = 9; // up to ৳99,99,99,999 so poisha stay far inside safe integers

/**
 * Reads an amount a shopkeeper typed, in taka, into whole poisha. Accepts Bangla or English digits,
 * commas, spaces, a leading ৳ and up to two decimals: "১,২৫০.৫" gives 125050. Anything else gives null.
 */
export function parseTaka(text: string): Poisha | null {
  const clean = toAsciiDigits(text).replace(/[\s,৳]/g, '');
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(clean);
  if (!match || match[1]!.length > MAX_TAKA_DIGITS) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0') || 0);
}

export interface ItemInput {
  name: string;
  code: string;
  /** Selling price, as typed. */
  price: string;
  /** Buying price, as typed. May be empty. */
  cost: string;
}

export type ItemField = 'name' | 'price' | 'cost';
export type ItemError = 'name_required' | 'name_too_long' | 'price_invalid' | 'cost_invalid';

export type ItemResult =
  | { ok: true; value: { name: string; code: string | null; price: Poisha; cost: Poisha } }
  | { ok: false; errors: Partial<Record<ItemField, ItemError>> };

/** The rules for adding an item while billing: a name and a selling price are enough. */
export function validateItem(input: ItemInput): ItemResult {
  const errors: Partial<Record<ItemField, ItemError>> = {};
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (!name) errors.name = 'name_required';
  else if (name.length > 255) errors.name = 'name_too_long';

  const price = parseTaka(input.price);
  if (price === null || price <= 0) errors.price = 'price_invalid';

  const costText = input.cost.trim();
  const cost = costText === '' ? 0 : parseTaka(costText);
  if (cost === null) errors.cost = 'cost_invalid';

  if (Object.keys(errors).length > 0 || price === null || cost === null) return { ok: false, errors };
  return { ok: true, value: { name, code: input.code.trim() || null, price, cost } };
}
