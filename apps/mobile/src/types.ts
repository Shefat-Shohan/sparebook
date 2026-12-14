import type { SearchItem } from '@sparebook/search';

/** An item as the counter shows it: search fields plus the selling price in poisha. */
export interface CounterItem extends SearchItem {
  rate: number;
}
