<?php

use App\Modules\Businesses\Http\Controllers\BusinessController;
use App\Modules\Businesses\Http\Controllers\MeController;
use App\Modules\Auth\Http\Controllers\DeviceController;
use App\Modules\Auth\Http\Controllers\OtpController;
use App\Modules\Shared\Http\Middleware\EnsureBusinessMember;
use App\Modules\Shared\Http\Middleware\SetBusinessContext;
use App\Modules\Sync\Http\Controllers\SyncController;
use Illuminate\Support\Facades\Context;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::post('/auth/otp', [OtpController::class, 'store'])->middleware('throttle:otp');
    Route::post('/auth/otp/verify', [OtpController::class, 'verify'])->middleware('throttle:otp-verify');
    Route::post('/auth/logout', [OtpController::class, 'destroy'])->middleware('auth:sanctum');

    Route::middleware(['auth:sanctum', 'throttle:api'])->group(function () {
        Route::get('/me', [MeController::class, 'show']);
        Route::get('/devices', [DeviceController::class, 'index']);
        Route::delete('/devices/{id}', [DeviceController::class, 'destroy'])->whereNumber('id');
        Route::post('/businesses', [BusinessController::class, 'store']);
    });

    Route::middleware(['auth:sanctum', 'throttle:sync', SetBusinessContext::class, EnsureBusinessMember::class])->group(function () {
        Route::post('/sync/push', [SyncController::class, 'push']);
        Route::get('/sync/pull', [SyncController::class, 'pull']);
    });

    Route::get('/health', fn () => ['status' => 'ok']);

    Route::middleware(SetBusinessContext::class)->get('/whoami', fn () => [
        'business_id' => Context::get('business_id'),
    ]);
});



