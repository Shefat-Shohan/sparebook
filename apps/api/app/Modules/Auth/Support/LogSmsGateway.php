<?php

namespace App\Modules\Auth\Support;

use App\Modules\Auth\Contracts\SmsGateway;
use Illuminate\Support\Facades\Log;

/** Development gateway. Replace with a Bangladeshi SMS gateway (plus a backup) chosen in the sprint 1 delivery test. */
class LogSmsGateway implements SmsGateway
{
    public function send(string $phoneE164, string $message): void
    {
        Log::info('SMS', ['to' => $phoneE164, 'message' => $message]);
    }
}
