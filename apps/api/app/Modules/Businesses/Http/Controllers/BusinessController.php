<?php

namespace App\Modules\Businesses\Http\Controllers;

use App\Modules\Auth\Models\Membership;
use App\Modules\Businesses\Http\Requests\StoreBusinessRequest;
use App\Modules\Businesses\Models\Business;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class BusinessController
{
    /** Creates a shop and makes the caller its owner. */
    public function store(StoreBusinessRequest $request): JsonResponse
    {
        $business = DB::transaction(function () use ($request) {
            $business = Business::create([
                ...$request->safe()->only(['name', 'district']),
                'kind' => $request->input('kind', 'retail'),
                'phone' => $request->user()->phone_e164,
            ]);
            Membership::create(['business_id' => $business->id, 'user_id' => $request->user()->id, 'role' => 'owner']);

            return $business;
        });

        return response()->json(['id' => $business->id, 'name' => $business->name, 'kind' => $business->kind, 'role' => 'owner'], 201);
    }
}
