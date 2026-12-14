<?php

namespace App\Modules\Trade\Support;

/** A sale whose money does not add up. The message is the shared error code (see packages/fixtures/sale-totals.json). */
final class SaleTotalsRefused extends \DomainException {}
