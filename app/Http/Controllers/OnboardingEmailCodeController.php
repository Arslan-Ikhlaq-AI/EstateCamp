<?php

namespace App\Http\Controllers;

use App\Mail\EmailVerificationCode;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;

/**
 * Proving the company's email while it signs up: a code is
 * emailed, and entering it marks that email as verified for this visitor.
 * Kept in the cache rather than the session, where a field being checked at
 * the same moment could write over it.
 */
class OnboardingEmailCodeController extends Controller
{
    /**
     * How long a code can be used, in minutes.
     */
    public const CODE_MINUTES = 10;

    /**
     * How many wrong guesses a code survives.
     */
    private const MAX_ATTEMPTS = 5;

    /**
     * How long a verified email stays verified while the sign-up is finished, in minutes.
     */
    private const VERIFIED_MINUTES = 120;

    /**
     * Email a new code, replacing the one before it.
     */
    public function store(Request $request): JsonResponse
    {
        $email = $this->email($request);
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $key = self::key($request, $email);

        try {
            // Sent at once rather than queued: the visitor is waiting for it.
            Mail::to($email)->send(new EmailVerificationCode($code));
        } catch (TransportExceptionInterface $exception) {
            report($exception);

            return response()->json(['message' => 'We could not send the code just now. Please try again in a moment.'], 503);
        }

        Cache::put("{$key}:code", Hash::make($code), now()->addMinutes(self::CODE_MINUTES));
        Cache::put("{$key}:attempts", 0, now()->addMinutes(self::CODE_MINUTES));

        return response()->json(['email' => $email]);
    }

    /**
     * Check the code that was entered.
     */
    public function verify(Request $request): JsonResponse
    {
        $email = $this->email($request);
        $code = (string) $request->validate(['code' => ['required', 'string', 'digits:6']], ['code.*' => 'Enter the 6-digit code from the email.'])['code'];
        $key = self::key($request, $email);
        $hash = Cache::get("{$key}:code");

        if (! $hash) {
            throw ValidationException::withMessages(['code' => 'This code has expired. Send a new one.']);
        }

        // Counted before the code is compared, so guesses sent together are all counted.
        if (Cache::increment("{$key}:attempts") > self::MAX_ATTEMPTS) {
            Cache::forget("{$key}:code");

            throw ValidationException::withMessages(['code' => 'Too many wrong codes. Send a new one.']);
        }

        if (! Hash::check($code, $hash)) {
            throw ValidationException::withMessages(['code' => 'That code is not right. Check the email and try again.']);
        }

        Cache::forget("{$key}:code");
        Cache::put("{$key}:verified", true, now()->addMinutes(self::VERIFIED_MINUTES));

        return response()->json(['email' => $email]);
    }

    /**
     * Whether this visitor has proved that `$email` is theirs.
     */
    public static function isVerified(Request $request, string $email): bool
    {
        return $email !== '' && Cache::get(self::key($request, $email).':verified') === true;
    }

    /**
     * Where this visitor's code for `$email` is kept. Their session's token
     * stands for the visitor, so one person's code never verifies another.
     */
    private static function key(Request $request, string $email): string
    {
        return 'onboarding.email:'.hash('sha256', $request->session()->token().'|'.Str::lower(trim($email)));
    }

    /**
     * The email in the request, in lower case.
     */
    private function email(Request $request): string
    {
        $request->merge(['email' => Str::lower(trim((string) $request->string('email')))]);

        return $request->validate(['email' => ['required', 'email', 'max:255']])['email'];
    }
}
