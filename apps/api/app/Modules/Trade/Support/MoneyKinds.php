<?php

namespace App\Modules\Trade\Support;

/**
 * The shop's money accounts and expense categories. Mirrors packages/domain/src/money-kinds.ts;
 * packages/fixtures/money-kinds.json keeps the two lists identical.
 */
final class MoneyKinds
{
    /** Where money is kept. Each is also a ledger account kind. */
    public const ACCOUNTS = ['cash', 'bank', 'bkash', 'nagad'];

    public const EXPENSE_CATEGORIES = ['rent', 'salary', 'electricity', 'transport', 'snacks', 'phone', 'repair', 'other'];
}
