<?php

namespace App\Modules\Auth\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** The phones signed in to one person's account, so a lost or stolen phone can be cut off from another. */
class DeviceController
{
    public function index(Request $request): JsonResponse
    {
        $current = $request->user()->currentAccessToken()->id;

        return response()->json([
            'devices' => $request->user()->tokens()->orderByDesc('last_used_at')->orderByDesc('id')->get()
                ->map(fn ($t) => [
                    'id' => $t->id,
                    'name' => $t->name,
                    'last_used_at' => $t->last_used_at?->toIso8601String(),
                    'created_at' => $t->created_at?->toIso8601String(),
                    'current' => $t->id === $current,
                ])->values(),
        ]);
    }

    /** Signs a device out. Only the caller's own devices can be named; anyone else's id is simply "not found". */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $token = $request->user()->tokens()->whereKey($id)->first();
        abort_if($token === null, 404);
        abort_if($token->id === $request->user()->currentAccessToken()->id, 422, 'use_logout_for_this_device');

        $token->delete();

        return response()->json(status: 204);
    }
}
