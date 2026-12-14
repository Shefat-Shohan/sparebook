import type { ExpenseCategory, MoneyAccount } from '@sparebook/domain';
import type { MessageKey } from '@sparebook/i18n';

export const ACCOUNT_LABEL: Record<MoneyAccount, MessageKey> = {
  cash: 'accountCash',
  bank: 'accountBank',
  bkash: 'accountBkash',
  nagad: 'accountNagad',
};

export const EXPENSE_LABEL: Record<ExpenseCategory, MessageKey> = {
  rent: 'expenseRent',
  salary: 'expenseSalary',
  electricity: 'expenseElectricity',
  transport: 'expenseTransport',
  snacks: 'expenseSnacks',
  phone: 'expensePhone',
  repair: 'expenseRepair',
  other: 'expenseOther',
};

/** What each kind of memo is called on lists, statements and the cash book. */
export const MEMO_TYPE_LABEL: Record<string, MessageKey> = {
  sale: 'typeSale',
  purchase: 'typePurchase',
  payment_in: 'typePaymentIn',
  payment_out: 'typePaymentOut',
  stock_adjustment: 'typeAdjust',
  expense: 'typeExpense',
  transfer: 'typeTransfer',
  money_adjust: 'typeMoneyAdjust',
};
