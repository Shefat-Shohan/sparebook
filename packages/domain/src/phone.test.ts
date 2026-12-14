import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { normalizePhone } from './phone';

describe('normalizePhone', () => {
  it('matches the shared fixtures (also run by the PHP tests)', () => {
    const cases = JSON.parse(readFileSync(new URL('../../fixtures/phone.json', import.meta.url), 'utf8')) as {
      input: string;
      expected: string | null;
    }[];
    for (const c of cases) expect(normalizePhone(c.input), JSON.stringify(c.input)).toBe(c.expected);
  });
});
