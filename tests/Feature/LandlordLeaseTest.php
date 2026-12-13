<?php

use App\Models\Cheque;
use App\Models\ChequeStatus;
use App\Models\HeadLease;
use App\Models\Landlord;
use App\Models\Property;
use App\Models\PropertyDocument;
use App\Models\User;
use App\Models\UserRole;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\LandlordSeeder;
use Database\Seeders\PropertySeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(10, 0));
    $this->seed(DatabaseSeeder::class);

    $this->superAdmin = User::where('email', 'omar.rahman@horizonfm.test')->sole();
    $this->alQuoz = Property::where('code', PropertySeeder::AL_QUOZ)->sole();
    $this->jebelAli = Property::where('code', PropertySeeder::JEBEL_ALI)->sole();
    $this->hamdan = Landlord::where('name', LandlordSeeder::HAMDAN)->sole();
    $this->currentLease = HeadLease::where('lease_number', 'HL-2026-0001')->sole();
});

/**
 * @return array<string, mixed>
 */
function validLeaseInput(Property $property, Landlord $landlord, array $overrides = []): array
{
    return [
        'property_id' => $property->id,
        'landlord_id' => $landlord->id,
        'start_date' => '2026-11-01',
        'end_date' => '2027-10-31',
        'annual_rent' => 120000,
        'payments_per_year' => 12,
        'security_deposit' => 10000,
        'notice_period_days' => 60,
        'status' => 'active',
        ...$overrides,
    ];
}

test('lists landlords with their running leases and rent', function () {
    $this->actingAs($this->superAdmin)
        ->get(route('landlords.index'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Landlords/Index')
            ->where('landlords.total', 2)
            ->where('summary.activeLeases', 1)
            ->where('summary.annualRent', 780000)
            ->where('summary.nextPayment.dueDate', '2027-01-01')
        );
});

test('adds a landlord, stores the IBAN without spaces and goes back to the list', function () {
    $this->actingAs($this->superAdmin)
        ->post(route('landlords.store'), [
            'landlord_type' => 'company',
            'name' => 'Oasis Real Estate L.L.C.',
            'iban' => 'ae07 0331 2345 6789 0123 456',
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect(route('landlords.index'));

    $landlord = Landlord::where('name', 'Oasis Real Estate L.L.C.')->sole();

    expect($landlord->company_id)->toBe($this->superAdmin->company_id)
        ->and($landlord->iban)->toBe('AE070331234567890123456');
});

test('saves changes to a landlord and goes back to the list', function () {
    $this->actingAs($this->superAdmin)
        ->put(route('landlords.update', $this->hamdan), [
            ...$this->hamdan->only(['landlord_type', 'name', 'iban']),
            'phone' => '+971 50 123 4567',
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect(route('landlords.index'));

    expect($this->hamdan->refresh()->phone)->toBe('+971 50 123 4567');
});

test('rejects an invalid IBAN', function (string $iban, string $message) {
    $this->actingAs($this->superAdmin)
        ->post(route('landlords.store'), ['landlord_type' => 'company', 'name' => 'Bad Bank', 'iban' => $iban])
        ->assertSessionHasErrors(['iban' => $message]);
})->with([
    'not an IBAN' => ['NOT-AN-IBAN', 'Enter a valid IBAN, such as AE07 0331 2345 6789 0123 456.'],
    'a UAE IBAN one character too long' => ['AE07 0331 2345 6789 0123 4567', 'IBANs starting with AE have 23 characters.'],
    'a UAE IBAN one character short' => ['AE07 0331 2345 6789 0123 45', 'IBANs starting with AE have 23 characters.'],
]);

test('adds a head lease, builds its cheque schedule and marks the property as leased', function () {
    $this->actingAs($this->superAdmin)
        ->post(route('head-leases.store'), validLeaseInput($this->alQuoz, $this->hamdan))
        ->assertSessionHasNoErrors();

    $lease = HeadLease::where('property_id', $this->alQuoz->id)->sole();

    $rent = $lease->cheques()->where('purpose', 'rent');

    expect($lease->lease_number)->toBe('HL-2026-0002')
        ->and((clone $rent)->count())->toBe(12)
        ->and((float) (clone $rent)->sum('amount'))->toBe(120000.0)
        ->and((clone $rent)->orderBy('sequence')->pluck('cheque_date')->map->toDateString()->take(3)->all())
        ->toBe(['2026-11-01', '2026-12-01', '2027-01-01'])
        ->and($lease->cheques()->where('purpose', 'security_deposit')->exists())->toBeFalse()
        ->and($lease->cheques()->distinct()->pluck('direction')->all())->toBe(['issued']);

    $this->alQuoz->refresh();

    expect($this->alQuoz->ownership_type)->toBe('leased')
        ->and($this->alQuoz->landlord->name)->toBe(LandlordSeeder::HAMDAN);
});

test('records the deposit paid in cash with its receipt and shows it on the lease page', function () {
    Storage::fake('local');

    $this->actingAs($this->superAdmin)
        ->post(route('head-leases.store'), validLeaseInput($this->alQuoz, $this->hamdan, [
            'deposit_method' => 'cash',
            'deposit_front_image' => UploadedFile::fake()->image('receipt.jpg'),
        ]))
        ->assertSessionHasNoErrors();

    $lease = HeadLease::where('property_id', $this->alQuoz->id)->sole();

    Storage::disk('local')->assertExists($lease->deposit_front_image_path);

    $this->actingAs($this->superAdmin)
        ->get(route('head-leases.show', $lease))
        ->assertInertia(fn (Assert $page) => $page
            ->where('lease.securityDeposit', 10000)
            ->where('lease.deposit.deposit_method', 'cash')
            ->where('lease.deposit.deposit_back_image_url', null)
            ->has('cheques', 12)
        );
});

test('adds a head lease with a new landlord and files its documents under it', function () {
    Storage::fake('public');

    $this->actingAs($this->superAdmin)
        ->post(route('head-leases.store'), validLeaseInput($this->alQuoz, $this->hamdan, [
            'landlord_mode' => 'new',
            'new_landlord' => ['landlord_type' => 'individual', 'name' => 'Saeed Al Mansoori', 'bank_name' => 'Emirates NBD', 'iban' => 'ae07 0331 2345 6789 0123 456'],
            'documents' => [['document_type' => 'passport', 'file' => UploadedFile::fake()->create('passport.pdf', 100, 'application/pdf')]],
        ]))
        ->assertSessionHasNoErrors();

    $lease = HeadLease::where('property_id', $this->alQuoz->id)->sole();
    $document = $lease->documents()->sole();

    expect($lease->landlord->name)->toBe('Saeed Al Mansoori')
        ->and($lease->landlord->company_id)->toBe($this->superAdmin->company_id)
        ->and($lease->landlord->bank_name)->toBe('Emirates NBD')
        ->and($lease->landlord->iban)->toBe('AE070331234567890123456')
        ->and($document->property_id)->toBe($this->alQuoz->id)
        ->and($document->document_type)->toBe('passport');
    Storage::disk('public')->assertExists(str_replace('/storage/', '', $document->file_url));
});

test('refuses a lease that overlaps another live lease on the same property', function () {
    $this->actingAs($this->superAdmin)
        ->post(route('head-leases.store'), validLeaseInput($this->jebelAli, $this->hamdan, ['start_date' => '2027-01-01', 'end_date' => '2027-12-31']))
        ->assertSessionHasErrors('start_date');

    expect(HeadLease::where('property_id', $this->jebelAli->id)->count())->toBe(2);
});

test('records a cheque to the landlord as cleared', function () {
    $cheque = $this->currentLease->cheques()->where('status', 'pending')->orderBy('cheque_date')->first();
    $cheque->applyEntry(['cheque_number' => '402605', 'bank_name' => 'Emirates NBD']);

    $this->actingAs($this->superAdmin)
        ->post(route('cheques.status', $cheque), ['cheque_status_id' => ChequeStatus::where('slug', 'approved')->value('id'), 'date' => '2026-10-17'])
        ->assertSessionHasNoErrors();

    expect($cheque->refresh()->status)->toBe('cleared')
        ->and($cheque->cleared_on->toDateString())->toBe('2026-10-17');
});

test('needs a date to mark a cheque cleared', function () {
    $cheque = $this->currentLease->cheques()->where('status', 'pending')->first();
    $cheque->applyEntry(['cheque_number' => '402606', 'bank_name' => 'Emirates NBD']);

    $this->actingAs($this->superAdmin)
        ->post(route('cheques.status', $cheque), ['cheque_status_id' => ChequeStatus::where('slug', 'approved')->value('id')])
        ->assertSessionHasErrors('date');
});

test('keeps a schedule that already has paid cheques when the rent changes', function () {
    $this->actingAs($this->superAdmin)
        ->put(route('head-leases.update', $this->currentLease), validLeaseInput($this->jebelAli, $this->currentLease->landlord, [
            'start_date' => '2026-01-01',
            'end_date' => '2028-12-31',
            'annual_rent' => 800000,
            'payments_per_year' => 4,
        ]))
        ->assertSessionHasNoErrors()
        ->assertSessionHas('success', fn (string $message) => str_contains($message, 'schedule was kept'));

    expect($this->currentLease->cheques()->where('purpose', 'rent')->count())->toBe(12)
        ->and((float) $this->currentLease->cheques()->where('purpose', 'rent')->max('amount'))->toBe(195000.0);
});

test('keeps a cheque\'s saved details when the form leaves them out', function () {
    $input = validLeaseInput($this->alQuoz, $this->hamdan, ['end_date' => '2028-10-31']);

    $this->actingAs($this->superAdmin)
        ->post(route('head-leases.store'), $input)
        ->assertSessionHasNoErrors();

    $lease = HeadLease::where('property_id', $this->alQuoz->id)->sole();
    $secondYear = fn () => $lease->cheques()->where('purpose', 'rent')->where('sequence', 13)->sole();
    $secondYear()->applyEntry(['cheque_number' => '402700', 'bank_name' => 'Emirates NBD']);

    $this->actingAs($this->superAdmin)
        ->put(route('head-leases.update', $lease), [...$input, 'cheques' => [['key' => 'rent:13', 'cheque_date' => '2027-11-01', 'amount' => 10000]]])
        ->assertSessionHasNoErrors();

    expect($secondYear()->cheque_number)->toBe('402700')
        ->and($secondYear()->bank_name)->toBe('Emirates NBD');
});

test('starts a renewal with the next term prefilled', function () {
    $this->actingAs($this->superAdmin)
        ->get(route('head-leases.create', ['renew' => $this->currentLease->id]))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('HeadLeases/Form')
            ->where('prefill.start_date', '2029-01-01')
            ->where('prefill.end_date', '2031-12-31')
            ->where('prefill.renewed_from_id', $this->currentLease->id)
            ->where('renewing.number', 'HL-2026-0001')
        );
});

test('lists the cheques still to write for landlords', function () {
    $this->actingAs($this->superAdmin)
        ->get(route('cheques.index', ['direction' => ['issued'], 'status' => ['pending']]))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Cheques/Index')
            ->where('cheques.total', 8)
            ->where('cheques.data.0.chequeDate', '2027-01-01')
            ->where('cheques.data.0.party.name', LandlordSeeder::AL_MARSA)
        );
});

test('sends the old landlord payments address to the cheques landlords hold', function () {
    $this->actingAs($this->superAdmin)
        ->get(route('landlord-payments.index'))
        ->assertRedirect('/cheques?direction%5B%5D=issued');
});

test('hides other companies\' landlords and leases', function () {
    $otherLease = HeadLease::factory()->create();

    $this->actingAs($this->superAdmin)->get(route('landlords.show', $otherLease->landlord))->assertNotFound();
    $this->actingAs($this->superAdmin)->get(route('head-leases.show', $otherLease))->assertNotFound();
    $this->actingAs($this->superAdmin)->get(route('head-leases.edit', $otherLease))->assertNotFound();

    $otherLease->syncCheques();

    $this->actingAs($this->superAdmin)
        ->post(route('cheques.status', $otherLease->cheques()->first()), ['cheque_status_id' => ChequeStatus::where('slug', 'cancelled')->value('id'), 'date' => '2026-10-17'])
        ->assertNotFound();
});

test('cannot lease another company\'s property', function () {
    $otherProperty = Property::factory()->create();

    $this->actingAs($this->superAdmin)
        ->post(route('head-leases.store'), validLeaseInput($otherProperty, $this->hamdan))
        ->assertSessionHasErrors('property_id');
});

test('shows a head lease with its property, what the property holds and its documents', function () {
    $this->actingAs($this->superAdmin)
        ->get(route('head-leases.show', $this->currentLease))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('HeadLeases/Show')
            ->where('property.code', PropertySeeder::JEBEL_ALI)
            ->where('property.rooms', $this->jebelAli->rooms()->count())
            ->where('property.shops', $this->jebelAli->shops()->count())
            ->where('property.apartments', $this->jebelAli->apartments()->count())
            ->has('documents', $this->jebelAli->documents()->count())
            ->where('documents.0.head_lease_id', $this->currentLease->id)
            ->where('lease.landlord.trade_license_number', 'CN-1187742')
            ->where('lease.landlord.tax_registration_number', '100456789000003')
            ->where('lease.landlord.account_name', 'Al Marsa Properties L.L.C.')
            ->where('lease.landlord.address', 'Office 702, Marsa Plaza, Dubai Festival City, Dubai')
            ->has('lease.landlord.notes')
        );
});

test('shows everything about a landlord: details, properties, money, every lease with all its cheques, and documents', function () {
    $landlord = $this->currentLease->landlord;
    $leaseIds = $landlord->headLeases()->pluck('id');
    $cheques = Cheque::query()->where('chequeable_type', (new HeadLease)->getMorphClass())->whereIn('chequeable_id', $leaseIds);

    $this->actingAs($this->superAdmin)
        ->get(route('landlords.show', $landlord))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Landlords/Show')
            ->where('landlord.name', LandlordSeeder::AL_MARSA)
            ->where('landlord.trade_license_number', 'CN-1187742')
            ->where('landlord.account_name', 'Al Marsa Properties L.L.C.')
            ->where('landlord.iban', 'AE070331234567890123456')
            ->where('landlord.address', 'Office 702, Marsa Plaza, Dubai Festival City, Dubai')
            ->where('properties.0.code', PropertySeeder::JEBEL_ALI)
            ->where('rent.activeLeases', 1)
            ->where('rent.annualRent', 780000)
            ->where('money.outstanding', fn ($outstanding) => (float) $outstanding === (float) (clone $cheques)->whereIn('status', ['pending', 'issued'])->sum('amount'))
            ->where('money.paid', fn ($paid) => (float) $paid === (float) (clone $cheques)->where('status', 'cleared')->sum('amount'))
            ->has('leases', 2)
            ->where('leases.0.number', 'HL-2026-0001')
            ->where('leases.0.property.code', PropertySeeder::JEBEL_ALI)
            ->has('leases.0.cheques', $this->currentLease->cheques()->count())
            ->where('leases.1.number', 'HL-2025-0001')
            ->has('documents', PropertyDocument::whereIn('head_lease_id', $leaseIds)->count())
            ->has('chequeStatuses', ChequeStatus::where('is_active', true)->whereIn('stage', Cheque::SHOWN_STATUSES)->count())
        );
});

test('leaves the cheques and money off the landlord page for users who may not see cheques', function () {
    $viewer = User::factory()->create([
        'company_id' => $this->superAdmin->company_id,
        'user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id,
        'permissions' => ['landlords.view'],
    ]);

    $this->actingAs($viewer)
        ->get(route('landlords.show', $this->currentLease->landlord))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('leases.0.number', 'HL-2026-0001')
            ->where('leases.0.cheques', null)
            ->where('money', null)
            ->where('chequeStatuses', [])
        );
});

test('shows a leased property\'s landlord with their details, their other properties and its head leases', function () {
    $marsaTower = Property::factory()->create([
        'company_id' => $this->jebelAli->company_id,
        'name' => 'Marsa Tower',
        'ownership_type' => 'leased',
        'landlord_id' => $this->jebelAli->landlord_id,
    ]);
    Property::factory()->create(['company_id' => $this->jebelAli->company_id, 'ownership_type' => 'leased', 'landlord_id' => $this->hamdan->id]);

    $this->actingAs($this->superAdmin)
        ->get(route('properties.show', $this->jebelAli))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Properties/Show')
            ->where('landlord.name', LandlordSeeder::AL_MARSA)
            ->where('landlord.type', 'company')
            ->where('landlord.contactName', 'Khalid Al Marsa')
            ->where('landlord.phone', '+971 4 456 7890')
            ->where('landlord.email', 'leasing@almarsa.test')
            ->where('landlord.address', 'Office 702, Marsa Plaza, Dubai Festival City, Dubai')
            ->where('landlord.tradeLicenseNumber', 'CN-1187742')
            ->where('landlord.taxRegistrationNumber', '100456789000003')
            ->where('landlord.bankName', 'Emirates NBD')
            ->where('landlord.iban', 'AE070331234567890123456')
            ->has('landlord.properties', 1)
            ->where('landlord.properties.0.id', $marsaTower->id)
            ->has('leases', 2)
            ->where('leases.0.number', 'HL-2026-0001')
            ->where('leases.0.status', 'active')
            ->where('leases.0.landlordName', LandlordSeeder::AL_MARSA)
            ->where('leases.1.number', 'HL-2025-0001')
            ->where('leases.1.status', 'expired')
        );
});

test('makes a leased property inactive once its lease ends with no renewal, and still lists it', function () {
    $this->travelTo(now()->setDate(2029, 1, 2));

    $this->artisan('leasing:refresh')->assertSuccessful();

    expect($this->currentLease->refresh()->status)->toBe('expired')
        ->and($this->jebelAli->refresh()->status)->toBe('inactive');

    $this->actingAs($this->superAdmin)
        ->get(route('properties.index', ['search' => PropertySeeder::JEBEL_ALI]))
        ->assertInertia(fn (Assert $page) => $page
            ->where('properties.total', 1)
            ->where('properties.data.0.status', 'inactive')
        );
});

test('keeps a property active while the renewal of its ended lease is drawn up', function () {
    $this->actingAs($this->superAdmin)
        ->post(route('head-leases.store'), validLeaseInput($this->jebelAli, $this->currentLease->landlord, [
            'start_date' => '2029-01-01',
            'end_date' => '2029-12-31',
            'renewed_from_id' => $this->currentLease->id,
            'status' => 'draft',
        ]))
        ->assertSessionHasNoErrors();

    $this->travelTo(now()->setDate(2029, 1, 2));
    $this->artisan('leasing:refresh')->assertSuccessful();

    expect($this->jebelAli->refresh()->status)->toBe('active');
});

test('makes the property inactive when its lease is terminated, and active again with a new lease', function () {
    $lease = $this->currentLease;

    $this->actingAs($this->superAdmin)
        ->put(route('head-leases.update', $lease), validLeaseInput($this->jebelAli, $lease->landlord, [
            ...$lease->only(['annual_rent', 'payments_per_year', 'security_deposit', 'notice_period_days']),
            'start_date' => $lease->start_date->toDateString(),
            'end_date' => $lease->end_date->toDateString(),
            'status' => 'terminated',
        ]))
        ->assertSessionHasNoErrors();

    expect($this->jebelAli->refresh()->status)->toBe('inactive');

    $this->actingAs($this->superAdmin)
        ->post(route('head-leases.store'), validLeaseInput($this->jebelAli, $this->hamdan))
        ->assertSessionHasNoErrors();

    expect($this->jebelAli->refresh()->status)->toBe('active');
});

test('pays rent only for the contract and holds the property through the landlord\'s free months after it', function () {
    $this->actingAs($this->superAdmin)
        ->post(route('head-leases.store'), validLeaseInput($this->alQuoz, $this->hamdan, ['rent_free_months' => 3, 'rent_free_at' => 'end']))
        ->assertSessionHasNoErrors();

    $lease = HeadLease::where('property_id', $this->alQuoz->id)->sole();
    $rent = $lease->cheques()->where('purpose', 'rent');

    expect((clone $rent)->count())->toBe(12)
        ->and((float) (clone $rent)->sum('amount'))->toBe(120000.0)
        ->and((clone $rent)->max('cheque_date'))->toStartWith('2027-10-01')
        ->and($lease->end_date->toDateString())->toBe('2027-10-31')
        ->and($lease->possession_start_date->toDateString())->toBe('2026-11-01')
        ->and($lease->possession_end_date->toDateString())->toBe('2028-01-31')
        ->and($this->alQuoz->refresh()->lease_end_date->toDateString())->toBe('2028-01-31');

    $this->actingAs($this->superAdmin)
        ->get(route('properties.show', $this->alQuoz))
        ->assertInertia(fn (Assert $page) => $page
            ->where('property.lease.rentFree.months', 3)
            ->where('property.lease.rentFree.at', 'end')
            ->where('property.lease.possessionEndDate', '2028-01-31')
        );

    $this->actingAs($this->superAdmin)
        ->get(route('head-leases.show', $lease))
        ->assertInertia(fn (Assert $page) => $page
            ->where('lease.rentFree.months', 3)
            ->where('lease.rentFree.from', '2027-11-01')
            ->where('lease.rentFree.until', '2028-01-31')
            ->where('lease.possessionEndDate', '2028-01-31')
        );
});

test('starts holding the property with the free months before the contract, and the cheques with the contract', function () {
    $this->actingAs($this->superAdmin)
        ->post(route('head-leases.store'), validLeaseInput($this->alQuoz, $this->hamdan, ['rent_free_months' => 2, 'rent_free_at' => 'start']))
        ->assertSessionHasNoErrors();

    $lease = HeadLease::where('property_id', $this->alQuoz->id)->sole();

    expect($lease->possession_start_date->toDateString())->toBe('2026-09-01')
        ->and($lease->possession_end_date->toDateString())->toBe('2027-10-31')
        ->and($lease->isRentFreeOn())->toBeTrue()
        ->and($lease->cheques()->where('purpose', 'rent')->min('cheque_date'))->toStartWith('2026-11-01');
});

test('keeps a lease running through its free months, then expires it and renews after them', function () {
    $this->actingAs($this->superAdmin)
        ->post(route('head-leases.store'), validLeaseInput($this->alQuoz, $this->hamdan, ['rent_free_months' => 3, 'rent_free_at' => 'end']))
        ->assertSessionHasNoErrors();
    $lease = HeadLease::where('property_id', $this->alQuoz->id)->sole();

    $this->travelTo(now()->setDate(2028, 1, 15));
    $this->artisan('leasing:refresh')->assertSuccessful();

    expect($lease->refresh()->status)->toBe('active');

    $this->actingAs($this->superAdmin)
        ->get(route('head-leases.create', ['renew' => $lease->id]))
        ->assertInertia(fn (Assert $page) => $page
            ->where('prefill.start_date', '2028-02-01')
            ->where('prefill.end_date', '2029-01-31')
        );

    $this->travelTo(now()->setDate(2028, 2, 1));
    $this->artisan('leasing:refresh')->assertSuccessful();

    expect($lease->refresh()->status)->toBe('expired');
});

test('counts the free months when checking a new lease does not overlap another', function () {
    $this->actingAs($this->superAdmin)
        ->post(route('head-leases.store'), validLeaseInput($this->alQuoz, $this->hamdan, ['rent_free_months' => 3, 'rent_free_at' => 'end']))
        ->assertSessionHasNoErrors();

    $this->actingAs($this->superAdmin)
        ->post(route('head-leases.store'), validLeaseInput($this->alQuoz, $this->hamdan, ['start_date' => '2028-01-01', 'end_date' => '2028-12-31']))
        ->assertSessionHasErrors('start_date');

    $this->actingAs($this->superAdmin)
        ->post(route('head-leases.store'), validLeaseInput($this->alQuoz, $this->hamdan, ['start_date' => '2028-02-01', 'end_date' => '2029-01-31']))
        ->assertSessionHasNoErrors();
});

test('needs to know whether the free months come before or after the contract', function () {
    $this->actingAs($this->superAdmin)
        ->post(route('head-leases.store'), validLeaseInput($this->alQuoz, $this->hamdan, ['rent_free_months' => 2]))
        ->assertSessionHasErrors('rent_free_at');
});
