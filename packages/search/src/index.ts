import { toAsciiDigits } from '@sparebook/domain/src/digits';

export interface SearchItem {
  id: string;
  name: string;
  code?: string | null;
  /** Quantity in thousandths. Zero or less ranks lower but is still found. */
  stockMilli?: number;
}

interface Indexed {
  item: SearchItem;
  name: string;
  words: string[];
  code: string;
}

/** Lower case, Bangla digits to ASCII, no punctuation, single spaces. NFC so Bangla letters have one encoding. */
export function normalize(text: string): string {
  return toAsciiDigits(text.normalize('NFC'))
    .toLowerCase()
    .replace(/[‌‍]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Part numbers and shop codes without spaces, dashes or dots: "13101-KRM-840" becomes "13101krm840". */
export function codeKey(text: string): string {
  return normalize(text).replace(/\s/g, '');
}

export type SearchIndex = Indexed[];

/** Keys are computed once, then every key press only scans them. */
export function buildIndex(items: SearchItem[]): SearchIndex {
  return items.map((item) => {
    const name = normalize(item.name);
    return { item, name, words: name.split(' '), code: item.code ? codeKey(item.code) : '' };
  });
}

function score(entry: Indexed, query: string, queryWords: string[], queryCode: string): number {
  let s = 0;
  if (entry.code && queryCode) {
    if (entry.code === queryCode) s = 1000;
    else if (entry.code.startsWith(queryCode)) s = 800;
    else if (entry.code.includes(queryCode)) s = 400;
  }
  if (queryWords.every((w) => entry.words.some((ew) => ew.startsWith(w)))) {
    s = Math.max(s, entry.name.startsWith(query) ? 700 : 600);
  } else if (entry.name.includes(query)) {
    s = Math.max(s, 300);
  }
  if (s === 0) return 0;
  return s + ((entry.item.stockMilli ?? 0) > 0 ? 50 : 0);
}

/**
 * Exact code first, then names where every typed word starts a word of the name, then substring matches.
 * Items in stock rank above equal matches that are out of stock. An empty query returns the first items.
 */
export function search(index: SearchIndex, rawQuery: string, limit = 30): SearchItem[] {
  const query = normalize(rawQuery);
  if (!query) return index.slice(0, limit).map((e) => e.item);

  const queryWords = query.split(' ');
  const queryCode = codeKey(rawQuery);

  return index
    .map((e) => ({ e, s: score(e, query, queryWords, queryCode) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s || a.e.name.localeCompare(b.e.name))
    .slice(0, limit)
    .map((r) => r.e.item);
}
