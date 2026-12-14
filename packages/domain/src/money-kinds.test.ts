import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXPENSE_CATEGORIES, MONEY_ACCOUNTS } from './money-kinds';

describe('money kinds (shared with the PHP tests)', () => {
  it('match the shared fixture exactly', () => {
    const f = JSON.parse(readFileSync(new URL('../../fixtures/money-kinds.json', import.meta.url), 'utf8')) as {
      accounts: string[]; expenseCategories: string[];
    };
    expect([...MONEY_ACCOUNTS]).toEqual(f.accounts);
    expect([...EXPENSE_CATEGORIES]).toEqual(f.expenseCategories);
  });
});
