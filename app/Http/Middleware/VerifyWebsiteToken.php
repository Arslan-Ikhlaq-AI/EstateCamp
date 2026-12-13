<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Lets through only the EstateCamp website, which sends the shared token
 * from config/services.php as a bearer token. With no token configured,
 * nothing gets through.
 */
class VerifyWebsiteToken
{
    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $token = (string) config('services.website.token');

        abort_if($token === '' || ! hash_equals($token, (string) $request->bearerToken()), Response::HTTP_UNAUTHORIZED);

        return $next($request);
    }
}
