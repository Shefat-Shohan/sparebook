<?php

namespace App\Modules\Sync\Http\Controllers;

use App\Modules\Sync\Http\Requests\PushRequest;
use App\Modules\Sync\Services\ApplyChange;
use App\Modules\Trade\Models\Document;
use App\Modules\Trade\Models\DocumentLine;
use App\Modules\Trade\Models\Item;
use App\Modules\Trade\Models\Party;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Context;
use Illuminate\Support\Facades\DB;

class SyncController
{
    private const PAGE = 2000;

    /** Changes are applied in the order the device made them; each in its own transaction. */
    public function push(PushRequest $request, ApplyChange $apply): JsonResponse
    {
        $businessId = Context::get('business_id');

        // The request validates the envelope; each change's data is validated by its own rules in ApplyChange.
        $results = collect($request->input('changes'))
            ->map(fn (array $change) => $apply->handle($businessId, $change))
            ->all();

        return response()->json(['results' => $results]);
    }

    /** Everything in the business with version above the cursor, plus tombstones, and the next cursor. */
    public function pull(Request $request): JsonResponse
    {
        $businessId = Context::get('business_id');
        $cursor = max(0, (int) $request->query('cursor', 0));
        $head = (int) DB::table('sync_counters')->where('business_id', $businessId)->value('counter');

        // table name => [query, unique tie-breaker column]
        $tables = [
            'items' => [Item::withTrashed(), 'id'], 'parties' => [Party::withTrashed(), 'id'],
            'documents' => [Document::query(), 'id'], 'document_lines' => [DocumentLine::query(), 'id'],
            'item_stock' => [DB::table('item_stock'), 'item_id'],
            'payment_allocations' => [DB::table('payment_allocations'), 'id'],
        ];

        $changes = [];
        $next = $head;
        foreach ($tables as $name => [$query, $tieBreaker]) {
            $rows = $query->where('business_id', $businessId)
                ->where('version', '>', $cursor)->where('version', '<=', $head)
                ->orderBy('version')->orderBy($tieBreaker)->limit(self::PAGE + 1)->get();

            if ($rows->count() > self::PAGE) {
                // Cut at a version boundary so rows written together are never split across pages.
                $last = $rows->take(self::PAGE)->last()->version;
                $rows = $rows->where('version', '<', $last)->values();
                $next = min($next, $last - 1);
            }
            $changes[$name] = $rows->toArray();
        }

        return response()->json(['cursor' => $next, 'has_more' => $next < $head, 'changes' => $changes]);
    }
}
