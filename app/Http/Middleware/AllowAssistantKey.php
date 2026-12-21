<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

/**
 * Lets another AI app in at /mcp with a key made for it on ECScout's page,
 * as long as the one who made it may still use ECScout: switching off the
 * user, their permission or the company's ECScout stops their keys too, and
 * so does the end of the company's plan.
 */
class AllowAssistantKey
{
    /**
     * What the key is good for, and nothing else.
     */
    public const ABILITY = 'records:read';

    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        $key = $user?->currentAccessToken();

        abort_unless(
            $key instanceof PersonalAccessToken
                && $key->can(self::ABILITY)
                && $user->is_active !== false
                && ! $user->staffMember?->signInHasEnded()
                && ! $user->planHasExpired()
                && $user->hasPermission('assistant.view'),
            Response::HTTP_FORBIDDEN,
        );

        return $next($request);
    }
}
