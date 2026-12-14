<?php

namespace App\Providers;

use App\Modules\Auth\Contracts\SmsGateway;
use App\Modules\Auth\Support\LogSmsGateway;
use App\Modules\Auth\Support\PhoneNumber;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(SmsGateway::class, LogSmsGateway::class);
    }

    public function boot(): void
    {
        // Each module owns its migrations.
        $this->loadMigrationsFrom(glob(app_path('Modules/*/Database/Migrations')));

        // OTP sends cost real money: limit per phone and per IP.
        RateLimiter::for('otp', fn (Request $r) => [
            Limit::perMinute(3)->by('phone:'.self::phoneKey($r)),
            Limit::perMinute(10)->by('ip:'.$r->ip()),
        ]);

        // Entering a code has its own budget, so a shopkeeper who asks for a second code is not locked out of
        // using it. Guessing is already capped at 5 wrong tries per code; this only slows scripted retries.
        RateLimiter::for('otp-verify', fn (Request $r) => [
            Limit::perMinute(10)->by('verify-phone:'.self::phoneKey($r)),
            Limit::perMinute(30)->by('verify-ip:'.$r->ip()),
        ]);

        // A phone syncs every few seconds at most; this stops a stuck loop or a stolen token from hammering the server.
        RateLimiter::for('sync', fn (Request $r) => Limit::perMinute(120)->by('user:'.($r->user()?->id ?? $r->ip())));
        RateLimiter::for('api', fn (Request $r) => Limit::perMinute(60)->by('user:'.($r->user()?->id ?? $r->ip())));

        $this->commands([\App\Modules\Shared\Console\BackupDatabase::class]);
    }

    /** One budget per real number, however it was typed (01…, +880…, Bangla digits). */
    private static function phoneKey(Request $r): string
    {
        $raw = (string) $r->input('phone');

        return PhoneNumber::normalize($raw) ?? $raw;
    }
}

