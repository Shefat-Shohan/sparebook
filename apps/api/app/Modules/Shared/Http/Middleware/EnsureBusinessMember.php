<?php

namespace App\Modules\Shared\Http\Middleware;

use App\Modules\Auth\Models\Membership;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Context;
use Symfony\Component\HttpFoundation\Response;

/** The signed-in user must belong to the business named in X-Business-Id. */
class EnsureBusinessMember
{
    public function handle(Request $request, Closure $next): Response
    {
        $isMember = Membership::where('business_id', Context::get('business_id'))
            ->where('user_id', $request->user()?->id)->exists();

        abort_unless($isMember, 403, 'not_a_member');

        return $next($request);
    }
}
