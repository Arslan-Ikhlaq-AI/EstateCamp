<?php

namespace App\Http\Controllers;

use App\Http\Requests\ProfileUpdateRequest;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Redirect;
use Inertia\Inertia;
use Inertia\Response;

class ProfileController extends Controller
{
    /**
     * Display the user's settings: their profile, password, the devices they
     * are signed in on, their preferences and their account.
     */
    public function edit(Request $request): Response
    {
        return Inertia::render('Profile/Edit', [
            'mustVerifyEmail' => $request->user() instanceof MustVerifyEmail,
            'status' => session('status'),
            'memberSince' => $request->user()->created_at?->toDateString(),
            'sessions' => $this->sessions($request),
        ]);
    }

    /**
     * Sign the user out everywhere but this device, once they confirm
     * their password.
     */
    public function destroyOtherSessions(Request $request): RedirectResponse
    {
        $request->validate([
            'password' => ['required', 'current_password'],
        ]);

        Auth::logoutOtherDevices($request->input('password'));

        if (config('session.driver') === 'database') {
            DB::connection(config('session.connection'))
                ->table(config('session.table', 'sessions'))
                ->where('user_id', $request->user()->getAuthIdentifier())
                ->where('id', '!=', $request->session()->getId())
                ->delete();
        }

        return back()->with('success', 'You were signed out on every other device.');
    }

    /**
     * Update the user's profile information.
     */
    public function update(ProfileUpdateRequest $request): RedirectResponse
    {
        $request->user()->fill($request->validated());

        if ($request->user()->isDirty('email')) {
            $request->user()->email_verified_at = null;
        }

        $request->user()->save();

        return Redirect::route('profile.edit');
    }

    /**
     * Delete the user's account.
     */
    public function destroy(Request $request): RedirectResponse
    {
        $request->validate([
            'password' => ['required', 'current_password'],
        ]);

        $user = $request->user();

        Auth::logout();

        $user->delete();

        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return Redirect::to('/');
    }

    /**
     * The devices the user is signed in on, the latest first, each with its
     * browser and system, address and when it was last used. Sessions are
     * only listed when they are kept in the database.
     *
     * @return list<array{id: string, browser: ?string, platform: ?string, isMobile: bool, ipAddress: ?string, lastActiveAt: string, isCurrent: bool}>
     */
    private function sessions(Request $request): array
    {
        if (config('session.driver') !== 'database') {
            return [];
        }

        return DB::connection(config('session.connection'))
            ->table(config('session.table', 'sessions'))
            ->where('user_id', $request->user()->getAuthIdentifier())
            ->orderByDesc('last_activity')
            ->get()
            ->map(fn (object $session) => [
                'id' => hash('xxh3', $session->id),
                ...self::device((string) $session->user_agent),
                'ipAddress' => $session->ip_address,
                'lastActiveAt' => Carbon::createFromTimestamp($session->last_activity)->toIso8601String(),
                'isCurrent' => $session->id === $request->session()->getId(),
            ])
            ->all();
    }

    /**
     * The browser and system a user agent names, and whether it is a phone
     * or tablet. Null when it cannot be told.
     *
     * @return array{browser: ?string, platform: ?string, isMobile: bool}
     */
    private static function device(string $userAgent): array
    {
        $platform = match (true) {
            (bool) preg_match('/iPhone|iPad|iPod/i', $userAgent) => 'iOS',
            (bool) preg_match('/Android/i', $userAgent) => 'Android',
            (bool) preg_match('/CrOS/i', $userAgent) => 'ChromeOS',
            (bool) preg_match('/Windows/i', $userAgent) => 'Windows',
            (bool) preg_match('/Macintosh|Mac OS X/i', $userAgent) => 'macOS',
            (bool) preg_match('/Linux/i', $userAgent) => 'Linux',
            default => null,
        };

        $browser = match (true) {
            (bool) preg_match('/Edg(e|A|iOS)?\//i', $userAgent) => 'Edge',
            (bool) preg_match('/OPR\/|Opera/i', $userAgent) => 'Opera',
            (bool) preg_match('/SamsungBrowser/i', $userAgent) => 'Samsung Internet',
            (bool) preg_match('/Firefox|FxiOS/i', $userAgent) => 'Firefox',
            (bool) preg_match('/Chrome|CriOS/i', $userAgent) => 'Chrome',
            (bool) preg_match('/Safari/i', $userAgent) => 'Safari',
            default => null,
        };

        return [
            'browser' => $browser,
            'platform' => $platform,
            'isMobile' => (bool) preg_match('/Mobile|Android|iPhone|iPad|iPod/i', $userAgent),
        ];
    }
}
