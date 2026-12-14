import { describe, expect, it } from 'vitest';
import { buildIndex, codeKey, normalize, search } from './index';

const index = buildIndex([
  { id: '1', name: 'ক্লাচ প্লেট (Pulsar 150)', code: '22201-KWP-900', stockMilli: 5000 },
  { id: '2', name: 'ক্লাচ কেবল', code: 'CC-12', stockMilli: 0 },
  { id: '3', name: 'ইঞ্জিন অয়েল ১ লিটার', code: 'OIL-1L', stockMilli: 12000 },
  { id: '4', name: 'Brake shoe Discover', code: '4510', stockMilli: 3000 },
]);

const ids = (q: string) => search(index, q).map((i) => i.id);

describe('normalize', () => {
  it('unifies digits, case and punctuation', () => {
    expect(normalize('  Pulsar-১৫০!  ')).toBe('pulsar 150');
  });

  it('makes part numbers match with or without dashes', () => {
    expect(codeKey('13101-KRM-840')).toBe('13101krm840');
    expect(ids('22201kwp900')).toEqual(['1']);
    expect(ids('22201 KWP 900')).toEqual(['1']);
  });
});

describe('search', () => {
  it('finds Bangla names by word prefix', () => {
    expect(ids('ক্লাচ')).toEqual(['1', '2']); // in stock first
    expect(ids('ইঞ্জিন')).toEqual(['3']);
  });

  it('finds by Bangla digits typed for ASCII codes', () => {
    expect(ids('৪৫১০')).toEqual(['4']);
  });

  it('ranks an exact code above a name match', () => {
    expect(ids('cc-12')[0]).toBe('2');
  });

  it('finds English words and mixed queries', () => {
    expect(ids('brake')).toEqual(['4']);
    expect(ids('pulsar 150')).toEqual(['1']);
  });

  it('returns the first items for an empty query and nothing for a miss', () => {
    expect(ids('')).toHaveLength(4);
    expect(ids('zzzz')).toEqual([]);
  });
});
