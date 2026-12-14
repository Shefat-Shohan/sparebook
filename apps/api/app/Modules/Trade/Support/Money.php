<?php

namespace App\Modules\Trade\Support;

/** Integer poisha only. Mirrors packages/domain/src/money.ts; shared cases live in packages/fixtures. */
final class Money
{
    /** qty in thousandths, rate in poisha; rounds half up. Non-negative inputs only. */
    public static function lineAmount(int $qtyMilli, int $ratePoisha): int
    {
        return intdiv($qtyMilli * $ratePoisha + 500, 1000);
    }
}
