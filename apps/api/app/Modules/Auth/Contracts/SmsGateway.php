<?php

namespace App\Modules\Auth\Contracts;

interface SmsGateway
{
    public function send(string $phoneE164, string $message): void;
}
