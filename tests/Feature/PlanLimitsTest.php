<?php

use App\Models\Company;
use App\Models\Property;
use App\Models\PropertyDocument;
use App\Models\Room;
use App\Models\User;
use App\Models\UserRole;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    Mail::fake();

    $this->company = Company::factory()->create();
    $this->superAdmin = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);
    $this->camp = Property::factory()->create(['company_id' => $this->company->id]);
});

/**
 * Keep the company to these limits.
 *
 * @param  array<string, mixed>  $limits
 */
function limitCompany(array $limits): void
{
    test()->company->forceFill($limits)->save();
}

/**
 * Send the form that adds one room, shop or apartment to the camp.
 */
function addUnit(string $kind, string $number): TestResponse
{
    $details = [
        'rooms' => ['room_number' => $number, 'floor_number' => 1, 'capacity' => 4, 'status' => 'active'],
        'shops' => ['shop_number' => $number, 'shop_type' => 'electronics', 'status' => 'vacant'],
        'apartments' => ['apartment_number' => $number, 'bedrooms' => 1, 'bathrooms' => 1, 'max_occupants' => 2, 'furnishing_status' => 'furnished', 'status' => 'vacant'],
    ];

    return test()->actingAs(test()->superAdmin->fresh())->post(route("{$kind}.store"), ['property_id' => test()->camp->id, ...$details[$kind]]);
}

test('counts rooms, shops and apartments together, and adds none past the limit', function (string $kind) {
    limitCompany(['unit_limit' => 3]);
    Room::factory()->create(['property_id' => $this->camp->id]);

    addUnit('shops', 'S-1')->assertSessionHasNoErrors();
    addUnit($kind, 'X-1')->assertSessionHasNoErrors();
    addUnit($kind, 'X-2')->assertSessionHasErrors('unit_limit');

    expect($this->company->unitCount())->toBe(3);
})->with(['rooms', 'shops', 'apartments']);

test('saves nothing of a property whose new rooms go past the limit', function () {
    Storage::fake('public');
    limitCompany(['unit_limit' => 4]);
    $rooms = fn (int $count) => ['units' => ['rooms' => [['count' => $count, 'first_number' => '101', 'capacity' => 4]]]];
    $details = [
        'name' => 'Renamed Camp',
        'code' => $this->camp->code,
        'property_type_id' => $this->camp->property_type_id,
        'status' => 'active',
        'country_code' => 'ae',
        'city' => 'Dubai',
        'address' => 'Camp 5, Muhaisnah 2',
        'ownership_type' => 'owned',
        'documents' => array_map(fn (string $type) => ['document_type' => $type, 'file' => UploadedFile::fake()->create("{$type}.pdf", 10, 'application/pdf')], PropertyDocument::REQUIRED_TYPES),
    ];

    $this->actingAs($this->superAdmin)->put(route('properties.update', $this->camp), [...$details, ...$rooms(5)])->assertSessionHasErrors('unit_limit');
    expect($this->camp->fresh()->name)->toBe($this->camp->name)->and($this->company->unitCount())->toBe(0);

    $this->actingAs($this->superAdmin)->put(route('properties.update', $this->camp), [...$details, ...$rooms(4)])->assertSessionHasNoErrors();
    expect($this->camp->fresh()->name)->toBe('Renamed Camp')->and($this->company->unitCount())->toBe(4);
});

test('lets a company past a lowered limit change what it has, but not add more', function () {
    [$room] = Room::factory()->count(3)->create(['property_id' => $this->camp->id]);
    limitCompany(['unit_limit' => 2]);

    $this->actingAs($this->superAdmin)
        ->put(route('rooms.update', $room), ['property_id' => $this->camp->id, 'room_number' => 'R-9', 'floor_number' => 1, 'capacity' => 6, 'status' => 'active'])
        ->assertSessionHasNoErrors();
    addUnit('rooms', 'R-10')->assertSessionHasErrors('unit_limit');

    expect($room->fresh()->room_number)->toBe('R-9');
});

test('has no limit until the company is given one', function () {
    Room::factory()->count(3)->create(['property_id' => $this->camp->id]);

    addUnit('rooms', 'R-10')->assertSessionHasNoErrors();
    $this->get(route('rooms.create'))->assertInertia(fn (Assert $page) => $page->where('unitAllowance', null));

    limitCompany(['unit_limit' => 1000]);
    $this->actingAs($this->superAdmin->fresh())->get(route('rooms.create'))
        ->assertInertia(fn (Assert $page) => $page->where('unitAllowance', ['used' => 4, 'limit' => 1000]));
});

test('adds no user past the limit, nor switches one back on', function () {
    limitCompany(['user_limit' => 2]);
    $add = fn (string $name) => $this->actingAs($this->superAdmin->fresh())->post(route('configuration.users.store'), [
        'first_name' => $name, 'last_name' => 'Haddad', 'email' => strtolower($name).'@example.test', 'role' => UserRole::OFFICE_ADMIN, 'password' => 'Layla-Passw0rd',
    ]);

    $add('Layla')->assertSessionHasNoErrors();
    $add('Omar')->assertSessionHasErrors('user_limit');
    $this->assertDatabaseMissing('users', ['email' => 'omar@example.test']);

    // Someone switched off gives their place to another.
    $layla = User::where('email', 'layla@example.test')->sole();
    $switch = fn (bool $isActive) => $this->actingAs($this->superAdmin->fresh())->patch(route('configuration.users.active', $layla), ['is_active' => $isActive]);
    $switch(false)->assertSessionHasNoErrors();
    $add('Omar')->assertSessionHasNoErrors();
    $switch(true)->assertSessionHasErrors('user_limit');
    expect($layla->fresh()->is_active)->toBeFalse();
});

test('lets only the platform admin change a company’s plan and its limits', function () {
    $platformAdmin = User::factory()->admin()->create();
    $input = ['disabled_features' => [], 'plan' => 'business', 'billing_cycle' => 'monthly', 'plan_price' => 4000, 'unit_limit' => 3500, 'user_limit' => null, 'assistant_daily_questions' => 20, 'has_team_chat' => false];

    $this->actingAs($this->superAdmin)->put(route('admin.companies.update', $this->company), $input)->assertForbidden();
    $this->actingAs($platformAdmin)->put(route('admin.companies.update', $this->company), [...$input, 'plan' => 'gold', 'unit_limit' => 0])->assertSessionHasErrors(['plan', 'unit_limit']);
    $this->actingAs($platformAdmin)->put(route('admin.companies.update', $this->company), $input)->assertSessionHasNoErrors();

    expect($this->company->fresh()->only(['plan', 'billing_cycle', 'plan_price', 'unit_limit', 'user_limit', 'assistant_daily_questions', 'assistant_monthly_questions', 'has_team_chat']))->toBe([
        'plan' => 'business', 'billing_cycle' => 'monthly', 'plan_price' => 4000, 'unit_limit' => 3500, 'user_limit' => null,
        'assistant_daily_questions' => 20, 'assistant_monthly_questions' => 620, 'has_team_chat' => false,
    ])->and($this->superAdmin->fresh()->canChat())->toBeFalse();

    $this->actingAs($platformAdmin)->get(route('admin.companies.edit', $this->company))
        ->assertInertia(fn (Assert $page) => $page->where('plan.unit_limit', 3500)->where('used', ['units' => 0, 'users' => 1])->has('plans', 4));
    $this->actingAs($platformAdmin)->get(route('admin.companies.index'))
        ->assertInertia(fn (Assert $page) => $page->where('companies.0.plan', 'Business')->where('companies.0.unitLimit', 3500));
});

test('takes the offer off the price until its last day, and gives two months of the year after it', function () {
    $this->travelTo('2027-01-10 19:59:00');
    $this->company->startPlan('basic', 'yearly');
    expect($this->company->plan_price)->toBe(5994);

    $this->travelTo('2027-01-10 20:01:00');
    $this->company->startPlan('basic', 'yearly');
    expect($this->company->plan_price)->toBe(9990)->and(Company::planOffer())->toBeNull();
});

test('keeps a company out once the last day of its plan is over, saying why', function () {
    $this->company->forceFill(['timezone' => 'Asia/Dubai', 'plan_ends_on' => '2027-01-20'])->save();
    $this->superAdmin->forceFill(['password' => 'Layla-Passw0rd'])->save();
    $signIn = fn () => $this->post('/login', ['email' => $this->superAdmin->email, 'password' => 'Layla-Passw0rd']);

    // 23:59 on the last day in Dubai.
    $this->travelTo('2027-01-20 19:59:00');
    $signIn()->assertSessionHasNoErrors();
    $this->get(route('dashboard'))->assertOk();

    // A minute later it is over, for someone already signed in too.
    $this->travelTo('2027-01-20 20:00:00');
    Auth::forgetGuards();
    $this->get(route('dashboard'))->assertRedirect(route('login'))->assertSessionHasErrors(['email' => 'Your plan has expired. Please contact the EstateCamp admin.']);
    $this->assertGuest();
    $signIn()->assertSessionHasErrors(['email' => 'Your plan has expired. Please contact the EstateCamp admin.']);
    $this->assertGuest();

    // A wrong password does not tell a stranger about the plan.
    $this->post('/login', ['email' => $this->superAdmin->email, 'password' => 'wrong'])->assertSessionHasErrors(['email' => trans('auth.failed')]);
});

test('lets the platform admin renew a plan, and never keeps them out themselves', function () {
    $this->travelTo('2027-01-25 08:00:00');
    $this->company->forceFill(['plan' => 'basic', 'plan_ends_on' => '2027-01-20'])->save();
    $platformAdmin = User::factory()->admin()->create(['company_id' => $this->company->id]);

    // From today when it is over, or on from its last day when it is not.
    $this->actingAs($platformAdmin)->get(route('admin.companies.edit', $this->company))
        ->assertInertia(fn (Assert $page) => $page->where('plan.hasExpired', true)->where('renewals', ['monthly' => '2027-02-24', 'yearly' => '2028-01-24']));
    $this->actingAs($platformAdmin)->put(route('admin.companies.update', $this->company), ['disabled_features' => [], 'plan_ends_on' => '2027-02-24'])->assertSessionHasNoErrors();

    expect($this->superAdmin->fresh()->planHasExpired())->toBeFalse()
        ->and($this->company->fresh()->planRenewals())->toBe(['monthly' => '2027-03-24', 'yearly' => '2028-02-24']);
});

test('runs a new company’s plan for a free month, then the month or the year it chose', function (string $billingCycle, string $lastDay) {
    $this->travelTo('2026-12-21 08:00:00');
    $this->company->startPlan('basic', $billingCycle);
    $company = $this->company->fresh();

    expect($company->plan_free_until->toDateString())->toBe('2027-01-20')
        ->and($company->plan_ends_on->toDateString())->toBe($lastDay)
        ->and($company->isInFreeMonth())->toBeTrue();

    $this->travelTo('2027-01-21 08:00:00');
    expect($company->isInFreeMonth())->toBeFalse();
})->with([['monthly', '2027-02-20'], ['yearly', '2028-01-20']]);

test('shows a company its plan on its profile', function () {
    $this->travelTo('2026-12-21 08:00:00');
    $this->company->startPlan('professional', 'monthly');

    $this->actingAs($this->superAdmin)->get(route('configuration.company'))->assertInertia(fn (Assert $page) => $page->where('plan', [
        'name' => 'Professional',
        'endsOn' => '2027-02-20',
        'freeUntil' => '2027-01-20',
        'units' => ['used' => 0, 'limit' => 3000],
        'users' => ['used' => 1, 'limit' => 25],
        'aiQuestions' => 50,
    ]));
});
