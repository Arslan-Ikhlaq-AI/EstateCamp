<?php

namespace App\Http\Middleware;

use App\Models\Company;
use Closure;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

/**
 * Signs out a staff member whose sign-in has ended because they left the
 * company, a user whose account was switched off, and everyone in a company
 * whose plan is over, on their next request.
 */
class EndFormerStaffSessions
{
    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        return match (true) {
            (bool) $user?->staffMember?->signInHasEnded() => $this->signOut($request)->with('status', 'Your sign-in ended when you left the company.'),
            $user?->is_active === false => $this->signOut($request)->with('status', 'Your account has been switched off.'),
            (bool) $user?->planHasExpired() => $this->signOut($request)->withErrors(['email' => Company::PLAN_EXPIRED]),
            default => $next($request),
        };
    }

    /**
     * End the session and go to the sign-in page, as a page of its own even
     * when a form was being saved (303).
     */
    private function signOut(Request $request): RedirectResponse
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route('login', status: Response::HTTP_SEE_OTHER);
    }
}
