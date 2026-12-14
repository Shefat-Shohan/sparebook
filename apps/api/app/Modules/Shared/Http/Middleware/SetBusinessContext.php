<?php

namespace App\Modules\Shared\Http\Middleware;

use App\Modules\Businesses\Models\Business;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Context;
use Symfony\Component\HttpFoundation\Response;

/**
 * Names the tenant for the request via X-Business-Id. Membership checks and the
 * PostgreSQL row-level-security setting (set_config app.business_id) arrive with auth.
 */
class SetBusinessContext
{
    public function handle(Request $request, Closure $next): Response
    {
        $id = $request->header('X-Business-Id');

        abort_unless(is_string($id) && Business::whereKey($id)->exists(), 400, 'business_required');

        Context::add('business_id', $id);

        return $next($request);
    }
}
