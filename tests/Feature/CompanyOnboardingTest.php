<?php

use App\Http\Requests\CompanyOnboardingRequest;
use App\Mail\AccountCredentials;
use App\Mail\WorkspaceReady;
use App\Models\Company;
use App\Models\StaffMember;
use App\Models\User;
use App\Models\UserRole;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Foundation\Vite;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Vite as ViteFacade;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

// Proving the company's email has its own tests, in OnboardingEmailCodeTest.
beforeEach(fn () => config(['onboarding.require_email_code' => false]));

/**
 * A complete sign-up: the company, its workspace, a super admin and two staff members.
 *
 * @return array<string, mixed>
 */
function onboardingInput(array $overrides = []): array
{
    return [
        'plan' => 'professional',
        'billing_cycle' => 'yearly',
        'name' => 'Atlas Living',
        'logo' => UploadedFile::fake()->image('atlas-logo.png', 256, 256),
        'legal_name' => 'Atlas Living Accommodation L.L.C.',
        'trade_license_number' => 'CN-7788123',
        'expiry_date' => '2027-06-30',
        'tax_registration_number' => '100555666700003',
        'email' => 'Hello@AtlasLiving.test',
        'phone' => '+971 4 555 0101',
        'website' => 'atlasliving.test',
        'country_code' => 'ae',
        'city' => 'Dubai',
        'address_line_1' => 'Office 801, Marina Plaza',
        'default_currency' => 'aed',
        'timezone' => 'Asia/Dubai',
        'admin_name' => 'Layla Haddad',
        'admin_email' => 'layla@atlasliving.test',
        'admin_password' => 'Layla-Passw0rd',
        'admin_password_confirmation' => 'Layla-Passw0rd',
        'team' => [
            ['name' => 'Ravi Menon', 'email' => 'ravi@atlasliving.test', 'role' => UserRole::OFFICE_ADMIN, 'password' => 'Ravi-Passw0rd'],
            // Left without a password, so one is generated.
            ['name' => 'Aisha Karim', 'email' => 'Aisha@AtlasLiving.test', 'role' => UserRole::AREA_MANAGER, 'password' => ''],
        ],
        'terms' => true,
        'terms_version' => Company::TERMS_VERSION,
        ...$overrides,
    ];
}

/**
 * One staff member for the sign-up's team.
 *
 * @return array{name: string, email: string, role: string}
 */
function staffMember(array $overrides = []): array
{
    return ['name' => 'Ravi Menon', 'email' => 'ravi@atlasliving.test', 'role' => UserRole::OFFICE_ADMIN, ...$overrides];
}

test('shows the sign-up steps with the roles on offer', function () {
    $this->get(route('onboarding.create'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Onboarding/Start')
            ->where('completed', null)
            ->has('roles', count(UserRole::BUILT_IN))
            ->where('roles.0.value', UserRole::SUPER_ADMIN)
            ->where('maxTeam', CompanyOnboardingRequest::MAX_TEAM)
            ->where('termsVersion', Company::TERMS_VERSION)
            // Every country is offered, each with its currency and its main time zone first.
            ->where('countries', function ($countries) {
                $unitedStates = collect($countries)->firstWhere('code', 'US');

                return count($countries) > 200 && $unitedStates['currency'] === 'USD' && $unitedStates['timezones'][0] === 'America/New_York';
            })
            // The currency and time zone are set by the country, so there are no lists to choose them from.
            ->missing('currencies')
            ->missing('timezones')
        );
});

test('shows no introduction video until its address is set', function () {
    config(['onboarding.intro_video.url' => null]);

    $this->get(route('onboarding.create'))->assertInertia(fn (Assert $page) => $page->where('introVideo', null));
});

test('shows the introduction video in its own site’s player, with how long it is', function (string $url, ?string $embedUrl) {
    config(['onboarding.intro_video' => ['url' => $url, 'minutes' => 7]]);

    $this->get(route('onboarding.create'))->assertInertia(fn (Assert $page) => $page
        ->where('introVideo', ['url' => $url, 'embedUrl' => $embedUrl, 'minutes' => 7])
    );
})->with([
    'YouTube' => ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1'],
    'a short YouTube link' => ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1'],
    'Vimeo' => ['https://vimeo.com/76979871', 'https://player.vimeo.com/video/76979871'],
    'Google Drive' => ['https://drive.google.com/file/d/1AbC-dEf_123/view?usp=sharing', 'https://drive.google.com/file/d/1AbC-dEf_123/preview'],
    'a video file' => ['https://estatecamp.ae/videos/how-it-works.mp4', null],
]);

test('sets up a company from any country, with its own tax number format', function () {
    Mail::fake();
    Storage::fake('public');

    $this->post(route('onboarding.store'), onboardingInput([
        'country_code' => 'us',
        'city' => 'Austin',
        'default_currency' => 'usd',
        'timezone' => 'America/Chicago',
        'phone' => '+1 512 555 0143',
        'tax_registration_number' => '12-3456789',
    ]))->assertSessionHasNoErrors();

    expect(Company::where('slug', 'atlas-living')->sole()->only(['country_code', 'default_currency', 'timezone', 'tax_registration_number']))->toBe([
        'country_code' => 'US',
        'default_currency' => 'USD',
        'timezone' => 'America/Chicago',
        'tax_registration_number' => '12-3456789',
    ]);
});

test('starts on the plan chosen on the website, which can be changed on the page', function (array $query, string $plan, string $billing) {
    $this->get(route('onboarding.create', $query))->assertInertia(fn (Assert $page) => $page
        ->has('plans', 4)
        ->where('chosen', ['plan' => $plan, 'billing_cycle' => $billing]));
})->with([
    'none chosen' => [[], 'basic', 'yearly'],
    'chosen' => [['plan' => 'business', 'billing' => 'monthly'], 'business', 'monthly'],
    'not a plan' => [['plan' => 'gold', 'billing' => ['monthly']], 'basic', 'yearly'],
]);

test('gives the company the limits of the plan it signed up on', function () {
    Mail::fake();
    Storage::fake('public');
    $this->travelTo('2026-12-21 12:00:00');

    $this->post(route('onboarding.store'), onboardingInput(['plan' => 'basic', 'billing_cycle' => 'monthly']))->assertSessionHasNoErrors();

    $company = Company::where('name', 'Atlas Living')->sole();
    expect($company->only(['plan', 'billing_cycle', 'plan_price', 'unit_limit', 'user_limit', 'assistant_daily_questions', 'has_team_chat']))->toBe([
        'plan' => 'basic', 'billing_cycle' => 'monthly', 'plan_price' => 699, 'unit_limit' => 1000, 'user_limit' => 5, 'assistant_daily_questions' => 10, 'has_team_chat' => false,
    ])->and($company->disabled_features)->toContain('payroll', 'quotations');
});

test('gives each company a sign-in address of its own from its name', function (string $name, string $slug) {
    Mail::fake();
    Storage::fake('public');
    Company::factory()->create(['slug' => 'atlas-living']);
    // A removed company keeps its address, so its old link never opens another company.
    Company::factory()->create(['slug' => 'atlas-living-2'])->delete();

    $this->post(route('onboarding.store'), onboardingInput(['name' => $name]))
        ->assertSessionHasNoErrors()
        ->assertSessionHas('onboarding.workspaceUrl', route('workspace', $slug));
})->with([
    'a name nobody else has' => ['Crescent Homes', 'crescent-homes'],
    'a name already in use' => ['Atlas Living', 'atlas-living-3'],
    'a name kept for the platform' => ['Admin', 'admin-2'],
    'a name with no letters or digits' => ['***', 'company'],
    'a name longer than an address' => [str_repeat('Northwind ', 10), 'northwind-northwind-northwind-nort'],
]);

test('publishes the Terms of Service a company accepts', function () {
    $this->get(route('terms'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component('Legal/Terms')->where('version', Company::TERMS_VERSION));
});

test('sets up the company with its logo, super admin and staff members, and emails each of them', function () {
    Mail::fake();
    Storage::fake('public');

    $this->post(route('onboarding.store'), onboardingInput())
        ->assertRedirect(route('onboarding.create'))
        ->assertSessionHas('onboarding.workspaceUrl', route('workspace', 'atlas-living'));

    $company = Company::where('slug', 'atlas-living')->sole();

    expect($company->only(['email', 'website', 'country_code', 'default_currency', 'status', 'contact_person_name', 'contact_person_email']))->toBe([
        'email' => 'hello@atlasliving.test',
        'website' => 'https://atlasliving.test',
        'country_code' => 'AE',
        'default_currency' => 'AED',
        'status' => 'active',
        'contact_person_name' => 'Layla Haddad',
        'contact_person_email' => 'layla@atlasliving.test',
    ])->and($company->expiry_date->toDateString())->toBe('2027-06-30')
        ->and($company->logo_url)->toStartWith("/storage/companies/{$company->id}/")
        ->and($company->terms_version)->toBe(Company::TERMS_VERSION)
        ->and($company->terms_accepted_at)->not->toBeNull()
        ->and($company->terms_accepted_ip)->toBe('127.0.0.1');

    Storage::disk('public')->assertExists(Str::after($company->logo_url, '/storage/'));

    $users = $company->users()->with('role')->orderBy('id')->get();

    // Nobody signing up becomes a platform admin, which would open every company's data.
    expect($users->map(fn (User $user) => [$user->email, $user->role->slug, $user->is_admin])->all())->toBe([
        ['layla@atlasliving.test', UserRole::SUPER_ADMIN, false],
        ['ravi@atlasliving.test', UserRole::OFFICE_ADMIN, false],
        ['aisha@atlasliving.test', UserRole::AREA_MANAGER, false],
    ]);

    // Everyone is active, and everyone but the super admin is on the company's staff, signed in as themselves.
    expect($users->every(fn (User $user) => $user->fresh()->is_active))->toBeTrue()
        ->and($users->map(fn (User $user) => $user->staffMember?->role->slug)->all())->toBe([null, 'administrator', 'regional_manager'])
        ->and(StaffMember::where('company_id', $company->id)->pluck('work_level')->unique()->all())->toBe(['head_office']);

    Mail::assertQueuedCount(4);
    // Nobody proved the company's email here, so it is not sent everyone's passwords.
    Mail::assertQueued(WorkspaceReady::class, fn (WorkspaceReady $mail) => $mail->hasTo('hello@atlasliving.test') && $mail->company->is($company) && $mail->passwords === []);

    $credentials = fn (string $email) => Mail::queued(AccountCredentials::class, fn (AccountCredentials $mail) => $mail->hasTo($email))->sole();

    // The passwords set on the form are the ones saved and emailed; the one left blank was generated.
    expect($credentials('layla@atlasliving.test'))->password->toBe('Layla-Passw0rd')->isGenerated->toBeFalse()
        ->and($credentials('ravi@atlasliving.test'))->password->toBe('Ravi-Passw0rd')->isGenerated->toBeFalse()
        ->and($credentials('aisha@atlasliving.test'))->isGenerated->toBeTrue()
        ->and(strlen($credentials('aisha@atlasliving.test')->password))->toBe(14);

    $users->each(fn (User $user) => expect(Hash::check($credentials($user->email)->password, $user->password))->toBeTrue());

    $this->post('/login', ['email' => 'layla@atlasliving.test', 'password' => 'Layla-Passw0rd']);
    $this->assertAuthenticatedAs($users->first());
});

test('turns away a sign-up that cannot be set up, creating nothing', function (array $overrides, string $field) {
    Mail::fake();
    Storage::fake('public');
    Company::factory()->create(['tax_registration_number' => '100999888700003']);
    User::factory()->create(['email' => 'existing@atlasliving.test']);

    // Nothing typed is flashed back, so no password is stored in the session.
    $this->post(route('onboarding.store'), onboardingInput($overrides))
        ->assertSessionHasErrors($field)
        ->assertSessionMissing('_old_input');

    expect(Company::count())->toBe(1)
        ->and(User::count())->toBe(1)
        ->and(Storage::disk('public')->allFiles())->toBe([]);
    Mail::assertNothingQueued();
})->with([
    'no plan' => [['plan' => ''], 'plan'],
    'unknown plan' => [['plan' => 'gold'], 'plan'],
    'more staff than the plan has places for' => [['plan' => 'basic', 'team' => array_map(fn (int $number) => staffMember(['email' => "staff{$number}@atlasliving.test"]), range(1, 5))], 'team'],
    'no logo' => [['logo' => null], 'logo'],
    'a PDF instead of a logo' => [fn () => ['logo' => UploadedFile::fake()->create('logo.pdf', 100, 'application/pdf')], 'logo'],
    'an SVG logo, which could carry script' => [fn () => ['logo' => UploadedFile::fake()->create('logo.svg', 10, 'image/svg+xml')], 'logo'],
    'a logo over 2 MB' => [fn () => ['logo' => UploadedFile::fake()->image('logo.png', 512, 512)->size(2049)], 'logo'],
    'a logo under 64 pixels' => [fn () => ['logo' => UploadedFile::fake()->image('logo.png', 48, 48)], 'logo'],
    'no currency' => [['default_currency' => ''], 'default_currency'],
    'an unknown time zone' => [['timezone' => 'Asia/Atlantis'], 'timezone'],
    'a tax number already registered' => [['tax_registration_number' => '100999888700003'], 'tax_registration_number'],
    'a malformed tax number' => [['tax_registration_number' => 'VAT#1234!'], 'tax_registration_number'],
    'a super admin who already has an account' => [['admin_email' => 'Existing@AtlasLiving.test'], 'admin_email'],
    'a staff member who already has an account' => [['team' => [staffMember(['email' => 'existing@atlasliving.test'])]], 'team.0.email'],
    'a staff member with the super admin’s email' => [['team' => [staffMember(['email' => 'layla@atlasliving.test'])]], 'team.0.email'],
    'two staff members with one email' => [['team' => [staffMember(), staffMember(['email' => 'RAVI@atlasliving.test'])]], 'team.1.email'],
    'a role that is not offered' => [['team' => [staffMember(['role' => 'owner'])]], 'team.0.role'],
    'no password for the super admin' => [['admin_password' => '', 'admin_password_confirmation' => ''], 'admin_password'],
    'a super admin password that is too short' => [['admin_password' => 'short', 'admin_password_confirmation' => 'short'], 'admin_password'],
    'passwords that do not match' => [['admin_password_confirmation' => 'Another-Passw0rd'], 'admin_password_confirmation'],
    'a staff member password that is too short' => [['team' => [staffMember(['password' => 'short'])]], 'team.0.password'],
    'more staff members than allowed' => [['team' => array_map(fn (int $number) => staffMember(['email' => "member{$number}@atlasliving.test"]), range(1, CompanyOnboardingRequest::MAX_TEAM + 1))], 'team'],
    'the terms not accepted' => [['terms' => false], 'terms'],
    'terms older than the ones in force' => [['terms_version' => '2020-01-01'], 'terms_version'],
    'the hidden field filled in' => [['fax' => '+971 4 000 0000'], 'fax'],
]);

test('checks one step at a time without setting anything up', function () {
    Company::factory()->create(['tax_registration_number' => '100999888700003']);
    User::factory()->create(['email' => 'existing@atlasliving.test']);

    $this->withHeaders(['Precognition' => 'true', 'Precognition-Validate-Only' => 'default_currency,timezone'])
        ->post(route('onboarding.store'), ['default_currency' => 'aed', 'timezone' => 'Asia/Dubai'])
        ->assertSuccessfulPrecognition();

    // Only the fields asked about are checked: the staff member's missing name is not reported.
    $this->withHeaders(['Precognition' => 'true', 'Precognition-Validate-Only' => 'tax_registration_number,team.*.email'])
        ->postJson(route('onboarding.store'), ['tax_registration_number' => '100999888700003', 'team' => [['email' => 'existing@atlasliving.test']]])
        ->assertUnprocessable()
        ->assertOnlyJsonValidationErrors(['tax_registration_number', 'team.0.email']);

    expect(Company::count())->toBe(1);
});

test('does not count checking the form as sending it', function () {
    Mail::fake();
    Storage::fake('public');

    foreach (range(1, 20) as $check) {
        $this->withHeaders(['Precognition' => 'true', 'Precognition-Validate-Only' => 'timezone'])
            ->post(route('onboarding.store'), ['timezone' => 'Asia/Dubai'])
            ->assertSuccessfulPrecognition();
    }

    $this->flushHeaders()->post(route('onboarding.store'), onboardingInput())->assertSessionHasNoErrors()->assertRedirect(route('onboarding.create'));
});

test('limits how many sign-ups one visitor can send in an hour', function () {
    foreach (range(1, 10) as $attempt) {
        $this->post(route('onboarding.store'))->assertSessionHasErrors('name');
    }

    $this->post(route('onboarding.store'))->assertTooManyRequests();
});

test('opens the sign-in page under the company’s name from its workspace address', function () {
    Company::factory()->create(['name' => 'Atlas Living', 'slug' => 'atlas-living']);

    $this->get('/w/atlas-living')->assertRedirect(route('login', ['workspace' => 'atlas-living']));

    $this->get(route('login', ['workspace' => 'atlas-living']))
        ->assertInertia(fn (Assert $page) => $page->component('Auth/Login')->where('workspace.name', 'Atlas Living'));

    $this->get('/w/nobody-here')->assertNotFound();
});

test('emails a user their workspace, role and password, encrypted while it waits to be sent', function () {
    $company = Company::factory()->create([
        'name' => 'Atlas Living',
        'slug' => 'atlas-living',
        'logo_url' => '/storage/companies/1/atlas-logo.png',
        'terms_version' => Company::TERMS_VERSION,
        'terms_accepted_at' => now(),
    ]);
    $user = User::factory()->create(['company_id' => $company->id, 'user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id]);

    $mail = new AccountCredentials($user, 'Tmp9xYz42QwErt', isGenerated: true);

    $mail->assertSeeInHtml('Tmp9xYz42QwErt')
        ->assertSeeInText('Tmp9xYz42QwErt')
        ->assertSeeInHtml('Temporary password')
        ->assertSeeInHtml(url('/storage/companies/1/atlas-logo.png'))
        ->assertSeeInHtml($company->workspaceUrl())
        ->assertSeeInHtml('Office Admin');

    expect($mail)->toBeInstanceOf(ShouldBeEncrypted::class);

    // A password chosen at sign-up is not called temporary.
    (new AccountCredentials($user, 'Ravi-Passw0rd', isGenerated: false))
        ->assertSeeInHtml('Ravi-Passw0rd')
        ->assertDontSeeInHtml('Temporary password');

    // Until its email is proved, the company sees who can sign in but no password.
    (new WorkspaceReady($company))
        ->assertHasSubject('Thank you for registering with '.config('app.name').', Atlas Living')
        ->assertSeeInOrderInHtml(['Thank you for registering', 'Company details', 'Atlas Living', $company->email, $company->phone, '1 user has been created', $user->name, $user->email])
        ->assertSeeInHtml('version '.Company::TERMS_VERSION)
        ->assertSeeInHtml('Office Admin')
        ->assertSeeInHtml('Sent to their own email')
        ->assertDontSeeInHtml('Keep this email private')
        ->assertSeeInText($company->workspaceUrl());
});

test('the thank-you email shows the plan chosen, its price, its free month and the days it starts and ends', function () {
    $this->travelTo(CarbonImmutable::parse('2026-12-22 10:00', 'Asia/Dubai'));
    $company = Company::factory()->create(['name' => 'Atlas Living', 'timezone' => 'Asia/Dubai']);
    $company->startPlan('professional', 'yearly');

    (new WorkspaceReady($company->fresh()))
        ->assertSeeInOrderInHtml(['Company details', 'Your plan', 'Professional', 'Yearly', 'AED '.number_format($company->plan_price).' a year', 'Up to 3,000', 'Your first month is free', '21 Jan 2027', 'AED '.number_format($company->plan_price).' on 22 Jan 2027', '22 Dec 2026', '21 Jan 2028', 'Sign-in details'])
        ->assertSeeInOrderInText(['YOUR PLAN', 'Selected plan: Professional (Yearly)', 'Starts on: 22 Dec 2026', 'Your first month is free: 22 Dec 2026 to 21 Jan 2027', 'First payment: AED', 'Ends on: 21 Jan 2028']);

    // A company from before the plans has none to show.
    (new WorkspaceReady(Company::factory()->create()))->assertDontSeeInHtml('Your plan');
});

test('the list of preloaded files stays within the 8 KB Apache accepts in a header line', function () {
    ViteFacade::swap(new class extends Vite
    {
        public function preloadedAssets(): array
        {
            return array_fill_keys(
                array_map(fn (int $number) => "https://app.estatecamp.test/build/assets/a-long-component-name-{$number}-Brmxb6Pq.js", range(1, 200)),
                ['rel="modulepreload"', 'as="script"'],
            );
        }
    });

    $link = $this->get(route('onboarding.create'))->assertOk()->headers->get('Link');

    expect($link)->not->toBeEmpty()->and(strlen($link))->toBeLessThan(8000);
});
