<?php

namespace App\Http\Controllers;

use App\Http\Requests\CompanyOnboardingRequest;
use App\Mail\AccountCredentials;
use App\Mail\WorkspaceReady;
use App\Models\Company;
use App\Models\StaffMember;
use App\Models\User;
use App\Models\UserRole;
use DateTimeZone;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use NumberFormatter;

/**
 * Signing a new company up from the marketing site: its details, its
 * workspace and its first users, starting with the super admin. Each user
 * signs in with the password set on the form, or a generated one when a
 * staff member was left without; everyone gets their sign-in by email, and the
 * company gets a thank-you with its details and all of its accounts.
 */
class CompanyOnboardingController extends Controller
{
    /**
     * Length of the passwords generated for staff members left without one.
     */
    private const PASSWORD_LENGTH = 14;

    /**
     * The time zone given to companies in countries that span several, where
     * the alphabetical first (America/Adak for the United States) would be
     * a poor guess. Countries with one zone need no entry.
     *
     * @var array<string, string>
     */
    private const MAIN_TIMEZONES = [
        'AU' => 'Australia/Sydney',
        'BR' => 'America/Sao_Paulo',
        'CA' => 'America/Toronto',
        'CL' => 'America/Santiago',
        'CY' => 'Asia/Nicosia',
        'ES' => 'Europe/Madrid',
        'FM' => 'Pacific/Pohnpei',
        'GL' => 'America/Nuuk',
        'KI' => 'Pacific/Tarawa',
        'MH' => 'Pacific/Majuro',
        'MN' => 'Asia/Ulaanbaatar',
        'MX' => 'America/Mexico_City',
        'PF' => 'Pacific/Tahiti',
        'PG' => 'Pacific/Port_Moresby',
        'PT' => 'Europe/Lisbon',
        'RU' => 'Europe/Moscow',
        'US' => 'America/New_York',
        'UZ' => 'Asia/Tashkent',
    ];

    /**
     * Show the sign-up steps, or what was set up once they are done.
     */
    public function create(Request $request): Response
    {
        return Inertia::render('Onboarding/Start', [
            'completed' => $request->session()->get('onboarding'),
            'roles' => collect(UserRole::BUILT_IN)->map(fn (array $role, string $value) => ['value' => $value, ...$role])->values(),
            'countries' => self::countries(),
            'maxTeam' => CompanyOnboardingRequest::MAX_TEAM,
            'plans' => Company::plans(),
            'offer' => Company::planOffer(),
            'freeMonths' => (int) config('plans.free_months'),
            // Chosen on the website's pricing page, and free to change here.
            'chosen' => [
                'plan' => $this->chosen($request, 'plan', array_keys(config('plans.plans')), config('plans.default')),
                'billing_cycle' => $this->chosen($request, 'billing', Company::BILLING_CYCLES, 'yearly'),
            ],
            'termsVersion' => Company::TERMS_VERSION,
            'requiresEmailCode' => config('onboarding.require_email_code'),
            'introVideo' => self::introVideo(),
        ]);
    }

    /**
     * The video about how EstateCamp works, shown over the sign-up page, or
     * null when none is set. `embedUrl` is the address of YouTube's, Vimeo's
     * or Google Drive's own player for a link to one of theirs, and null for
     * any other address, which is played as a video file.
     *
     * @return array{url: string, embedUrl: ?string, minutes: int}|null
     */
    public static function introVideo(): ?array
    {
        $url = trim((string) config('onboarding.intro_video.url'));

        if ($url === '') {
            return null;
        }

        return [
            'url' => $url,
            'embedUrl' => self::embedUrlOf($url),
            'minutes' => max(1, (int) config('onboarding.intro_video.minutes')),
        ];
    }

    /**
     * The address of the player for a YouTube, Vimeo or Google Drive link,
     * or null when `$url` is not one of theirs.
     */
    private static function embedUrlOf(string $url): ?string
    {
        $players = [
            '~^https?://(?:www\.|m\.)?youtube\.com/(?:watch\?(?:.*&)?v=|embed/|shorts/|live/)([\w-]{6,})~i' => 'https://www.youtube-nocookie.com/embed/%s?rel=0&modestbranding=1',
            '~^https?://youtu\.be/([\w-]{6,})~i' => 'https://www.youtube-nocookie.com/embed/%s?rel=0&modestbranding=1',
            '~^https?://(?:www\.)?youtube-nocookie\.com/embed/([\w-]{6,})~i' => 'https://www.youtube-nocookie.com/embed/%s?rel=0&modestbranding=1',
            '~^https?://(?:www\.|player\.)?vimeo\.com/(?:video/)?(\d+)~i' => 'https://player.vimeo.com/video/%s',
            '~^https?://drive\.google\.com/(?:file/d/|open\?id=)([\w-]+)~i' => 'https://drive.google.com/file/d/%s/preview',
        ];

        foreach ($players as $pattern => $player) {
            if (preg_match($pattern, $url, $match) === 1) {
                return sprintf($player, $match[1]);
            }
        }

        return null;
    }

    /**
     * What the address asks for under `$key` when it is one of `$options`, else `$default`.
     *
     * @param  list<string>  $options
     */
    private function chosen(Request $request, string $key, array $options, string $default): string
    {
        $value = $request->query($key);

        return is_string($value) && in_array($value, $options, true) ? $value : $default;
    }

    /**
     * Every country, with its time zones (the main one first) and its
     * currency where PHP's intl extension knows it: what a company works in
     * is set by its country. Country names are left to the browser. The
     * property form offers the same countries.
     *
     * @return list<array{code: string, currency: ?string, timezones: list<string>}>
     */
    public static function countries(): array
    {
        return Cache::remember('onboarding.countries', now()->addDay(), function (): array {
            $zonesByCountry = [];

            foreach (DateTimeZone::listIdentifiers() as $zone) {
                $code = (new DateTimeZone($zone))->getLocation()['country_code'] ?? null;

                // Antarctica's research stations do not sign up; "??" marks zones with no country.
                if (is_string($code) && preg_match('/^[A-Z]{2}$/', $code) && $code !== 'AQ') {
                    $zonesByCountry[$code][] = $zone;
                }
            }

            ksort($zonesByCountry);

            return collect($zonesByCountry)->map(fn (array $zones, string $code): array => [
                'code' => $code,
                'currency' => self::currencyOf($code),
                'timezones' => array_values(array_unique([...array_intersect([self::MAIN_TIMEZONES[$code] ?? null], $zones), ...$zones])),
            ])->values()->all();
        });
    }

    /**
     * The currency used in a country, or null when the intl extension is
     * missing or the country has none of its own.
     */
    private static function currencyOf(string $countryCode): ?string
    {
        if (! class_exists(NumberFormatter::class)) {
            return null;
        }

        $currency = (new NumberFormatter("en_{$countryCode}", NumberFormatter::CURRENCY))->getTextAttribute(NumberFormatter::CURRENCY_CODE);

        return preg_match('/^[A-Z]{3}$/', (string) $currency) && $currency !== 'XXX' ? $currency : null;
    }

    /**
     * Create the company and its users, then email each of them.
     */
    public function store(CompanyOnboardingRequest $request): RedirectResponse
    {
        $details = $request->validated();

        [$company, $accounts] = DB::transaction(function () use ($details, $request) {
            $company = Company::create([
                ...collect($details)->only([
                    'name', 'legal_name', 'trade_license_number', 'expiry_date', 'tax_registration_number',
                    'email', 'phone', 'website', 'country_code', 'city', 'address_line_1', 'default_currency', 'timezone',
                ])->all(),
                'slug' => Company::availableSlug($details['name']),
                'status' => 'active',
                // The record of who accepted which Terms of Service, and when.
                'terms_version' => Company::TERMS_VERSION,
                'terms_accepted_at' => now(),
                'terms_accepted_ip' => $request->ip(),
                // The super admin is who the platform talks to about the account.
                'contact_person_name' => $details['admin_name'],
                'contact_person_email' => $details['admin_email'],
            ]);

            $company->startPlan($details['plan'], $details['billing_cycle']);

            // Stored where the company profile keeps it, which needs the company's id first.
            $company->update(['logo_url' => '/storage/'.$request->file('logo')->store("companies/{$company->id}", 'public')]);

            $people = [
                ['name' => $details['admin_name'], 'email' => $details['admin_email'], 'role' => UserRole::SUPER_ADMIN, 'password' => $details['admin_password']],
                ...($details['team'] ?? []),
            ];

            $accounts = array_map(fn (array $person) => $this->createAccount($company, $person), $people);

            return [$company, $accounts];
        });

        // Everyone's passwords go to the company's email, but only once it was proved: a mistyped one would hand them to a stranger.
        $sendsAllAccounts = OnboardingEmailCodeController::isVerified($request, $company->email);

        $passwords = $sendsAllAccounts
            ? collect($accounts)->mapWithKeys(fn (array $account) => [$account['user']->id => Arr::only($account, ['password', 'isGenerated'])])->all()
            : [];

        Mail::to($company->email)->queue(new WorkspaceReady($company, $passwords));

        foreach ($accounts as ['user' => $user, 'password' => $password, 'isGenerated' => $isGenerated]) {
            Mail::to($user)->queue(new AccountCredentials($user, $password, $isGenerated));
        }

        return to_route('onboarding.create')->with('onboarding', [
            'company' => $company->name,
            'plan' => $company->planName(),
            'logoUrl' => $company->logo_url,
            'workspaceUrl' => $company->workspaceUrl(),
            'companyEmail' => $company->email,
            'sendsAllAccounts' => $sendsAllAccounts,
            'users' => array_map(fn (array $account) => [
                'name' => $account['user']->name,
                'email' => $account['user']->email,
                'role' => $account['user']->role->name,
                'isGenerated' => $account['isGenerated'],
            ], $accounts),
        ]);
    }

    /**
     * A user of the company with `$person`'s role, signing in with the
     * password chosen for them or, when none was, a generated one. None of
     * them is a platform admin: that flag opens every company's data. Every
     * one but the super admin is also on the company's staff.
     *
     * @param  array{name: string, email: string, role: string, password?: ?string}  $person
     * @return array{user: User, password: string, isGenerated: bool}
     */
    private function createAccount(Company $company, array $person): array
    {
        $isGenerated = blank($person['password'] ?? null);
        $password = $isGenerated ? Str::password(self::PASSWORD_LENGTH, symbols: false) : $person['password'];

        $user = new User;
        $user->forceFill([
            'name' => $person['name'],
            'email' => $person['email'],
            'password' => $password,
            'company_id' => $company->id,
            'user_role_id' => UserRole::builtIn($person['role'])->id,
            'is_admin' => false,
            'is_active' => true,
            'email_verified_at' => now(),
        ])->save();

        StaffMember::createForUser($user);

        return ['user' => $user, 'password' => $password, 'isGenerated' => $isGenerated];
    }
}
