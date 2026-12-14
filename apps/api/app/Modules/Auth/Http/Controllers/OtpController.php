<?php

namespace App\Modules\Auth\Http\Controllers;

use App\Models\User;
use App\Modules\Auth\Contracts\SmsGateway;
use App\Modules\Auth\Http\Requests\RequestOtpRequest;
use App\Modules\Auth\Http\Requests\VerifyOtpRequest;
use App\Modules\Auth\Models\OtpCode;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class OtpController
{
    private const MAX_ATTEMPTS = 5;

    public function store(RequestOtpRequest $request, SmsGateway $sms): JsonResponse
    {
        $phone = $request->phone();
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);

        OtpCode::where('phone_e164', $phone)->whereNull('consumed_at')->update(['consumed_at' => now()]);
        OtpCode::create([
            'phone_e164' => $phone,
            'code_hash' => Hash::make($code),
            'expires_at' => now()->addMinutes(5),
        ]);

        $sms->send($phone, "আপনার কোড: {$code}");

        return response()->json(['sent' => true], 202);
    }

    public function verify(VerifyOtpRequest $request): JsonResponse
    {
        $phone = $request->phone();

        $otp = OtpCode::where('phone_e164', $phone)
            ->whereNull('consumed_at')
            ->where('expires_at', '>', now())
            ->latest('id')
            ->first();

        abort_if($otp === null || $otp->attempts >= self::MAX_ATTEMPTS, 422, 'otp_invalid');

        if (! Hash::check($request->string('code'), $otp->code_hash)) {
            $otp->increment('attempts');
            abort(422, 'otp_invalid');
        }

        $token = DB::transaction(function () use ($otp, $phone, $request) {
            $otp->update(['consumed_at' => now()]);
            $user = User::firstOrCreate(['phone_e164' => $phone], ['name' => $phone]);

            // One token per registered device; revoking it logs that device out.
            return $user->createToken($request->string('device_name'))->plainTextToken;
        });

        return response()->json(['token' => $token]);
    }

    public function destroy(\Illuminate\Http\Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();

        return response()->json(status: 204);
    }
}
