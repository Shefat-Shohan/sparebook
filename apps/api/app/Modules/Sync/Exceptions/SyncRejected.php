<?php

namespace App\Modules\Sync\Exceptions;

use RuntimeException;

/** A change the server refuses. Carries a machine code the apps turn into Bangla or English text. */
class SyncRejected extends RuntimeException
{
    public function __construct(public readonly string $errorCode, public readonly array $details = [])
    {
        parent::__construct($errorCode);
    }
}
