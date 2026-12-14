<?php

namespace App\Modules\Businesses\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class MeController
{
    /** The signed-in user and every shop they belong to, so the app can pick one. */
    public function show(Request $request): JsonResponse
    {
        $user = $request->user();

        $businesses = DB::table('memberships')
            ->join('businesses', 'businesses.id', '=', 'memberships.business_id')
            ->where('memberships.user_id', $user->id)
            ->orderBy('businesses.name')->orderBy('businesses.id')
            ->get(['businesses.id', 'businesses.name', 'businesses.kind', 'memberships.role']);

        return response()->json([
            'user' => ['id' => $user->id, 'phone_e164' => $user->phone_e164],
            'businesses' => $businesses,
        ]);
    }
}
