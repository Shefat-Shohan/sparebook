/**
 * The shop's money accounts and expense categories. Mirrors apps/api/app/Modules/Trade/Support/MoneyKinds.php;
 * packages/fixtures/money-kinds.json keeps the two lists identical.
 */
export const MONEY_ACCOUNTS = ['cash', 'bank', 'bkash', 'nagad'] as const;
export type MoneyAccount = (typeof MONEY_ACCOUNTS)[number];

export const EXPENSE_CATEGORIES = ['rent', 'salary', 'electricity', 'transport', 'snacks', 'phone', 'repair', 'other'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const isMoneyAccount = (v: unknown): v is MoneyAccount => MONEY_ACCOUNTS.includes(v as MoneyAccount);
