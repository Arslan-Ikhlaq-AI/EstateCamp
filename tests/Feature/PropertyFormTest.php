<?php

use App\Models\Cheque;
use App\Models\Client;
use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\Landlord;
use App\Models\Property;
use App\Models\PropertyDocument;
use App\Models\PropertyType;
use App\Models\RoomType;
use App\Models\User;
use Database\Seeders\PortfolioSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * One upload for each document every property must have.
 *
 * @return list<array<string, mixed>>
 */
function requiredPropertyDocuments(): array
{
    return array_map(fn (string $type) => [
        'document_type' => $type,
        'file' => UploadedFile::fake()->create("{$type}.pdf", 100, 'application/pdf'),
    ], PropertyDocument::REQUIRED_TYPES);
}

/**
 * @return array<string, mixed>
 */
function validPropertyInput(array $overrides = []): array
{
    return [
        'name' => 'Sonapur Labour Camp',
        'code' => 'HFM-SNP-01',
        'property_type_id' => PropertyType::where('slug', 'worker_accommodation')->value('id'),
        'status' => 'active',
        'country_code' => 'ae',
        'city' => 'Dubai',
        'address' => 'Camp 5, Muhaisnah 2',
        'makani_number' => '3012345678',
        'ownership_type' => 'leased',
        'landlord_mode' => 'existing',
        'landlord_id' => Landlord::where('name', 'Al Marsa Properties L.L.C.')->value('id'),
        'lease_start_date' => '2026-01-01',
        'lease_end_date' => '2027-12-31',
        'annual_rent' => 240000,
        'payments_per_year' => 4,
        'documents' => requiredPropertyDocuments(),
        ...$overrides,
    ];
}

test('guests are redirected to the login page', function () {
    $this->get(route('properties.create'))->assertRedirect(route('login'));
});

test('users without a company cannot add properties', function () {
    $this->actingAs(User::factory()->create())
        ->get(route('properties.create'))
        ->assertForbidden();
});

describe('for the seeded demo company', function () {
    beforeEach(function () {
        $this->seed(PortfolioSeeder::class);
        Storage::fake('public');

        $this->superAdmin = User::where('email', 'omar.rahman@horizonfm.test')->sole();
    });

    test('shows the add form with its options', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('properties.create'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Properties/Form')
                ->where('property', null)
                ->has('propertyTypes', 3)
                ->where('documentTypes', PropertyDocument::TYPES)
                ->has('landlords', 1)
                ->where('landlords.0.name', 'Al Marsa Properties L.L.C.')
            );
    });

    test('places a new property in the company\'s country and offers the cities it already uses', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('properties.create'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('defaultLocation', ['country_code' => 'AE', 'city' => 'Dubai'])
                ->where('places', [['country_code' => 'AE', 'city' => 'Dubai']])
                ->where('countries', fn ($countries) => collect($countries)->contains('AE') && collect($countries)->contains('SA'))
            );
    });

    test('adds a property with its cover and documents', function () {
        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput([
                'cover_image' => UploadedFile::fake()->image('cover.jpg'),
                'documents' => [[
                    'document_type' => 'tenancy_contract',
                    'title' => 'Ejari',
                    'file' => UploadedFile::fake()->create('ejari.pdf', 200, 'application/pdf'),
                    'issued_on' => '2026-01-01',
                    'expires_on' => '2027-12-31',
                ], ...array_slice(requiredPropertyDocuments(), 1)],
            ]))
            ->assertRedirect(route('properties.index'))
            ->assertSessionHas('success', 'Sonapur Labour Camp was added.');

        $property = Property::where('code', 'HFM-SNP-01')->sole();
        $document = $property->documents()->where('document_type', 'tenancy_contract')->sole();

        expect($property->company_id)->toBe($this->superAdmin->company_id)
            ->and($property->country_code)->toBe('AE')
            ->and($property->landlord->name)->toBe('Al Marsa Properties L.L.C.')
            ->and($property->documents()->count())->toBe(4);
        expect($document->title)->toBe('Ejari');
        Storage::disk('public')->assertExists(str_replace('/storage/', '', $property->cover_image_url));
        Storage::disk('public')->assertExists(str_replace('/storage/', '', $document->file_url));
    });

    test('adds a property as active worker accommodation when the form sends no type or status', function () {
        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput(['property_type_id' => '', 'status' => '']))
            ->assertSessionHasNoErrors()
            ->assertRedirect(route('properties.index'));

        $property = Property::where('code', 'HFM-SNP-01')->sole();

        expect($property->propertyType->slug)->toBe('worker_accommodation')
            ->and($property->status)->toBe('active');
    });

    test('keeps an edited property\'s type and status when the form sends none', function () {
        $property = Property::where('code', 'HFM-JBA-01')->sole();
        $property->update(['status' => 'under_maintenance']);

        $this->actingAs($this->superAdmin)
            ->put(route('properties.update', $property), validPropertyInput([
                'code' => 'HFM-JBA-01',
                'property_type_id' => '',
                'status' => '',
            ]))
            ->assertSessionHasNoErrors()
            ->assertRedirect(route('properties.index'));

        expect($property->refresh()->propertyType->slug)->toBe('staff_accommodation')
            ->and($property->status)->toBe('under_maintenance');
    });

    test('adds a new landlord from the property form and links it', function () {
        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput([
                'landlord_mode' => 'new',
                'landlord_id' => null,
                'new_landlord' => [
                    'landlord_type' => 'individual',
                    'name' => 'Saeed Al Mansoori',
                    'phone' => '+971 50 222 3344',
                    'email' => 'saeed@example.test',
                    'id_number' => '784-1975-1234567-1',
                    'tax_registration_number' => '100456789000003',
                    'bank_name' => 'Emirates NBD',
                    'account_name' => 'Saeed Al Mansoori',
                    'iban' => 'ae07 0331 2345 6789 0123 456',
                ],
            ]))
            ->assertRedirect(route('properties.index'));

        $landlord = Landlord::where('name', 'Saeed Al Mansoori')->sole();

        expect($landlord->company_id)->toBe($this->superAdmin->company_id)
            ->and($landlord->landlord_type)->toBe('individual')
            ->and($landlord->phone)->toBe('+971 50 222 3344')
            ->and($landlord->id_number)->toBe('784-1975-1234567-1')
            ->and($landlord->tax_registration_number)->toBe('100456789000003')
            ->and($landlord->bank_name)->toBe('Emirates NBD')
            ->and($landlord->account_name)->toBe('Saeed Al Mansoori')
            ->and($landlord->iban)->toBe('AE070331234567890123456')
            ->and(Property::where('code', 'HFM-SNP-01')->sole()->landlord_id)->toBe($landlord->id);
    });

    test('rejects another company\'s landlord', function () {
        $otherLandlord = Company::factory()->create()->landlords()->create(['landlord_type' => 'company', 'name' => 'Elsewhere Holdings']);

        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput(['landlord_id' => $otherLandlord->id]))
            ->assertSessionHasErrors('landlord_id');

        $this->assertDatabaseMissing('properties', ['code' => 'HFM-SNP-01']);
    });

    test('adds rooms, shops and apartments in numbered batches', function () {
        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput([
                'total_floors' => 3,
                'total_units' => 8,
                'units' => [
                    'rooms' => [
                        ['count' => 3, 'first_number' => '101', 'capacity' => 4, 'monthly_rent' => 1800],
                        ['count' => 2, 'first_number' => '201', 'capacity' => 6],
                    ],
                    'shops' => [['count' => 2, 'first_number' => 'S-09', 'area_sqm' => 30]],
                    'apartments' => [['count' => 1, 'first_number' => 'A-101', 'bedrooms' => 2, 'bathrooms' => 1]],
                ],
            ]))
            ->assertRedirect(route('properties.index'))
            ->assertSessionHas('success', 'Sonapur Labour Camp was added. 5 rooms, 2 shops and 1 apartment were added.');

        $property = Property::where('code', 'HFM-SNP-01')->sole();

        expect($property->rooms()->orderBy('room_number')->pluck('room_number')->all())->toBe(['101', '102', '103', '201', '202'])
            ->and((float) $property->rooms()->where('room_number', '101')->sole()->monthly_rent)->toBe(1800.0)
            ->and($property->rooms()->distinct()->pluck('room_type_id')->all())->toBe([RoomType::dormitoryId()])
            ->and($property->total_rooms)->toBe(5)
            ->and($property->total_capacity)->toBe(24)
            ->and($property->shops()->orderBy('shop_number')->pluck('shop_number')->all())->toBe(['S-09', 'S-10'])
            ->and($property->apartments()->sole()->apartment_number)->toBe('A-101')
            ->and($property->total_floors)->toBe(3)
            ->and($property->total_units)->toBe(8);
    });

    test('adds units floor by floor or block by block, keeping each one\'s floor or block', function () {
        $floors = array_map(
            fn (int $floor) => ['count' => 2, 'first_number' => "{$floor}01", 'floor_number' => $floor, 'capacity' => 4],
            range(1, 25),
        );

        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput([
                'units' => [
                    'rooms' => $floors,
                    'shops' => [['count' => 2, 'first_number' => 'A-01', 'block' => 'A'], ['count' => 1, 'first_number' => 'B-01', 'block' => 'B']],
                ],
            ]))
            ->assertRedirect(route('properties.index'));

        $property = Property::where('code', 'HFM-SNP-01')->sole();

        expect($property->rooms()->count())->toBe(50)
            ->and($property->rooms()->where('room_number', '2502')->value('floor_number'))->toBe(25)
            ->and($property->rooms()->whereNotNull('block')->exists())->toBeFalse()
            ->and($property->shops()->orderBy('shop_number')->pluck('block', 'shop_number')->all())->toBe(['A-01' => 'A', 'A-02' => 'A', 'B-01' => 'B']);
    });

    test('skips the floors a kind leaves empty, since rooms, shops and apartments share the floors', function () {
        $emptyFloor = fn (int $floor) => ['count' => '', 'prefix' => (string) $floor, 'first_number' => "{$floor}01", 'floor_number' => $floor, 'area_sqm' => ''];

        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput([
                'units' => [
                    'rooms' => [
                        ['count' => 2, 'first_number' => '101', 'floor_number' => 1, 'capacity' => 4],
                        ['count' => 2, 'first_number' => '201', 'floor_number' => 2, 'capacity' => 4],
                    ],
                    'shops' => [['count' => 1, 'first_number' => '101', 'floor_number' => 1], $emptyFloor(2)],
                    'apartments' => [$emptyFloor(1) + ['bedrooms' => 1, 'bathrooms' => 1], $emptyFloor(2) + ['bedrooms' => 1, 'bathrooms' => 1]],
                ],
            ]))
            ->assertRedirect(route('properties.index'))
            ->assertSessionHas('success', 'Sonapur Labour Camp was added. 4 rooms and 1 shop were added.');

        $property = Property::where('code', 'HFM-SNP-01')->sole();

        expect($property->shops()->pluck('floor_number', 'shop_number')->all())->toBe(['101' => 1])
            ->and($property->apartments()->exists())->toBeFalse();
    });

    test('points an error at its floor row after skipping the empty ones before it', function () {
        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput([
                'units' => ['shops' => [['count' => '', 'first_number' => '101', 'floor_number' => 1], ['count' => 1, 'first_number' => '201', 'floor_number' => 2, 'area_sqm' => -5]]],
            ]))
            ->assertSessionHasErrors('units.shops.1.area_sqm')
            ->assertSessionDoesntHaveErrors('units.shops.0.count');

        $this->assertDatabaseMissing('properties', ['code' => 'HFM-SNP-01']);
    });

    test('adds a batch of more than a hundred rooms', function () {
        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput([
                'total_units' => 150,
                'units' => ['rooms' => [['count' => 150, 'first_number' => '101', 'capacity' => 1]]],
            ]))
            ->assertRedirect(route('properties.index'));

        $property = Property::where('code', 'HFM-SNP-01')->sole();

        expect($property->rooms()->count())->toBe(150)
            ->and($property->rooms()->orderByDesc('room_number')->value('room_number'))->toBe('250');
    });

    test('keeps the facility counts without creating rooms for them', function () {
        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput([
                'medical_rooms' => 1,
                'kitchens' => 2,
                'washrooms' => 12,
                'supervisor_rooms' => 0,
            ]))
            ->assertRedirect(route('properties.index'));

        $property = Property::where('code', 'HFM-SNP-01')->sole();

        expect($property->only(['medical_rooms', 'kitchens', 'washrooms', 'supervisor_rooms']))
            ->toBe(['medical_rooms' => 1, 'kitchens' => 2, 'washrooms' => 12, 'supervisor_rooms' => 0])
            ->and($property->unitCount())->toBe(0);

        $this->get(route('properties.show', $property))
            ->assertInertia(fn (Assert $page) => $page
                ->where('property.facilities.washrooms', 12)
                ->where('property.facilities.supervisor_rooms', 0)
            );
    });

    test('counts the property\'s saved units against its number of units', function () {
        $property = Property::where('code', 'HFM-JBA-01')->sole();
        $originalTotal = $property->total_units;

        $this->actingAs($this->superAdmin)
            ->put(route('properties.update', $property), validPropertyInput([
                'code' => 'HFM-JBA-01',
                'total_units' => $property->unitCount(),
                'units' => ['shops' => [['count' => 1, 'first_number' => 'S-90']]],
            ]))
            ->assertSessionHasErrors('total_units');

        expect($property->refresh()->total_units)->toBe($originalTotal);
    });

    test('rejects unit numbers already used in the property', function () {
        $property = Property::where('code', 'HFM-AQZ-01')->sole();

        $this->actingAs($this->superAdmin)
            ->put(route('properties.update', $property), validPropertyInput([
                'code' => 'HFM-AQZ-01',
                'units' => ['rooms' => [['count' => 2, 'first_number' => '100', 'capacity' => 2]]],
            ]))
            ->assertSessionHasErrors(['units.rooms.0.first_number' => 'Room 101 already exists in this property.']);

        expect($property->rooms()->where('room_number', '100')->exists())->toBeFalse();
    });

    test('lists the property\'s units on the edit form, locking those with records', function () {
        $property = Property::where('code', 'HFM-AQZ-01')->sole();
        $let = $property->rooms()->where('room_number', '102')->sole();
        $contract = Contract::factory()->create(['client_id' => Client::factory()->create(['company_id' => $property->company_id])->id]);
        ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $property->id, 'room_id' => $let->id]);

        $this->actingAs($this->superAdmin)
            ->get(route('properties.edit', $property))
            ->assertInertia(fn (Assert $page) => $page
                ->has('existingUnits.rooms', 5)
                ->where('existingUnits.rooms.0', fn ($room) => $room['number'] === '101' && $room['floor_number'] === 1 && $room['block'] === 'A' && $room['capacity'] === 8 && $room['area_sqm'] == 38 && $room['locked'] === false)
                ->where('existingUnits.rooms.1.number', '102')
                ->where('existingUnits.rooms.1.locked', true)
            );
    });

    test('changes, swaps, removes and adds single units from the edit form', function () {
        $property = Property::where('code', 'HFM-AQZ-01')->sole();
        $rooms = $property->rooms()->get()->keyBy('room_number');

        $this->actingAs($this->superAdmin)
            ->put(route('properties.update', $property), validPropertyInput([
                'code' => 'HFM-AQZ-01',
                'unit_edits' => ['rooms' => [
                    $rooms['101']->id => ['id' => $rooms['101']->id, 'number' => '101', 'capacity' => 6, 'area_sqm' => 40],
                    $rooms['201']->id => ['id' => $rooms['201']->id, 'number' => '202', 'capacity' => 4, 'area_sqm' => 24],
                    $rooms['202']->id => ['id' => $rooms['202']->id, 'number' => '201', 'capacity' => 6, 'area_sqm' => 30],
                    'new1' => ['number' => '104', 'floor_number' => 1, 'block' => 'A', 'capacity' => 2],
                ]],
                'removed_units' => ['rooms' => [$rooms['103']->id]],
            ]))
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success', 'Sonapur Labour Camp was updated. 1 room was added. 3 rooms were changed. 1 room was removed.');

        $added = $property->rooms()->where('room_number', '104')->sole();

        expect($rooms['101']->refresh()->only(['capacity', 'area_sqm']))->toBe(['capacity' => 6, 'area_sqm' => '40.00'])
            ->and($rooms['201']->refresh()->room_number)->toBe('202')
            ->and($rooms['202']->refresh()->room_number)->toBe('201')
            ->and($added->only(['floor_number', 'block', 'capacity', 'status', 'room_type_id']))->toBe(['floor_number' => 1, 'block' => 'A', 'capacity' => 2, 'status' => 'active', 'room_type_id' => RoomType::dormitoryId()])
            ->and($property->refresh()->total_rooms)->toBe(5)
            ->and($property->total_capacity)->toBe(6 + 8 + 4 + 6 + 2);
        $this->assertSoftDeleted($rooms['103']);
    });

    test('refuses to remove a unit with records or to reuse a kept number', function () {
        $property = Property::where('code', 'HFM-AQZ-01')->sole();
        $rooms = $property->rooms()->get()->keyBy('room_number');
        $contract = Contract::factory()->create(['client_id' => Client::factory()->create(['company_id' => $property->company_id])->id]);
        ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $property->id, 'room_id' => $rooms['201']->id]);

        $this->actingAs($this->superAdmin)
            ->put(route('properties.update', $property), validPropertyInput([
                'code' => 'HFM-AQZ-01',
                'unit_edits' => ['rooms' => [
                    $rooms['101']->id => ['id' => $rooms['101']->id, 'number' => '102', 'capacity' => 8],
                ]],
                'removed_units' => ['rooms' => [$rooms['201']->id]],
            ]))
            ->assertSessionHasErrors([
                'removed_units.rooms' => "Room 201 can't be removed: it has contracts, rentals or maintenance on record.",
                "unit_edits.rooms.{$rooms['101']->id}.number" => 'Room 102 already exists in this property.',
            ]);

        expect($rooms['101']->refresh()->room_number)->toBe('101');
        $this->assertNotSoftDeleted($rooms['201']);
    });

    test('drops landlord and lease details from owned properties', function () {
        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput(['ownership_type' => 'owned']))
            ->assertRedirect(route('properties.index'));

        $property = Property::where('code', 'HFM-SNP-01')->sole();

        expect($property->landlord_id)->toBeNull()
            ->and($property->lease_end_date)->toBeNull()
            ->and($property->headLeases()->exists())->toBeFalse()
            ->and(Landlord::count())->toBe(1);
    });

    test('sets up the head lease of a leased property and files its documents under it', function () {
        $this->travelTo('2026-10-17');

        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput(['ejari_number' => 'EJ-2026-555', 'security_deposit' => 20000]))
            ->assertRedirect(route('properties.index'));

        $property = Property::where('code', 'HFM-SNP-01')->sole();
        $lease = $property->headLeases()->sole();

        expect($lease->landlord_id)->toBe($property->landlord_id)
            ->and($lease->start_date->toDateString())->toBe('2026-01-01')
            ->and($lease->end_date->toDateString())->toBe('2027-12-31')
            ->and((float) $lease->annual_rent)->toBe(240000.0)
            ->and($lease->ejari_number)->toBe('EJ-2026-555')
            ->and($lease->status)->toBe('active')
            ->and($lease->cheques()->where('purpose', 'rent')->count())->toBe(8)
            ->and($property->documents()->where('head_lease_id', $lease->id)->count())->toBe(4);
    });

    test('updates the terms of the property\'s current lease and rebuilds its schedule', function () {
        $this->travelTo('2026-10-17');
        $this->actingAs($this->superAdmin)->post(route('properties.store'), validPropertyInput());
        $property = Property::where('code', 'HFM-SNP-01')->sole();

        $this->actingAs($this->superAdmin)
            ->put(route('properties.update', $property), validPropertyInput(['annual_rent' => 300000, 'payments_per_year' => 2]))
            ->assertRedirect(route('properties.index'));

        $lease = $property->headLeases()->sole();

        expect((float) $lease->annual_rent)->toBe(300000.0)
            ->and($lease->cheques()->where('purpose', 'rent')->count())->toBe(4);
    });

    test('adds a property whose lease has already ended as inactive, and makes it active when the lease is extended', function () {
        $this->travelTo('2026-10-17');
        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput(['lease_start_date' => '2025-07-01', 'lease_end_date' => '2026-06-30']))
            ->assertRedirect(route('properties.index'));
        $property = Property::where('code', 'HFM-SNP-01')->sole();

        expect($property->status)->toBe('inactive')
            ->and($property->headLeases()->sole()->status)->toBe('expired');

        $this->actingAs($this->superAdmin)
            ->put(route('properties.update', $property), validPropertyInput(['lease_start_date' => '2025-07-01', 'lease_end_date' => '2027-06-30']))
            ->assertRedirect(route('properties.index'));

        expect($property->refresh()->status)->toBe('active')
            ->and($property->headLeases()->sole()->status)->toBe('active');
    });

    test('keeps a property in use through the landlord\'s free months after its lease, and edits the contract dates', function () {
        $this->travelTo('2026-10-17');
        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput([
                'lease_start_date' => '2025-07-01',
                'lease_end_date' => '2026-06-30',
                'rent_free_months' => 6,
                'rent_free_at' => 'end',
            ]))
            ->assertRedirect(route('properties.index'));
        $property = Property::where('code', 'HFM-SNP-01')->sole();
        $lease = $property->headLeases()->sole();

        expect($property->status)->toBe('active')
            ->and($property->lease_end_date->toDateString())->toBe('2026-12-31')
            ->and($lease->status)->toBe('active')
            ->and($lease->end_date->toDateString())->toBe('2026-06-30')
            ->and($lease->cheques()->where('purpose', 'rent')->count())->toBe(4);

        $this->actingAs($this->superAdmin)
            ->get(route('properties.edit', $property))
            ->assertInertia(fn (Assert $page) => $page
                ->where('property.lease_start_date', '2025-07-01')
                ->where('property.lease_end_date', '2026-06-30')
                ->where('property.rent_free_months', 6)
                ->where('property.rent_free_at', 'end')
            );
    });

    test('records the cheque details and photos entered with a leased property', function () {
        $this->travelTo('2026-10-17');
        Storage::fake('local');

        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput([
                'cheques' => [[
                    'key' => 'rent:1',
                    'cheque_number' => '000123',
                    'bank_name' => 'Emirates NBD',
                    'front_image' => UploadedFile::fake()->image('front.jpg'),
                    'back_image' => UploadedFile::fake()->image('back.jpg'),
                ]],
            ]))
            ->assertRedirect(route('properties.index'));

        $property = Property::where('code', 'HFM-SNP-01')->sole();
        $lease = $property->headLeases()->sole();
        $cheque = $lease->cheques()->where('purpose', 'rent')->where('sequence', 1)->sole();

        expect($cheque->cheque_number)->toBe('000123')
            ->and($cheque->bank_name)->toBe('Emirates NBD')
            ->and($cheque->status)->toBe('issued')
            ->and($lease->cheques()->where('purpose', 'rent')->where('status', 'pending')->count())->toBe(7);

        Storage::disk('local')->assertExists([$cheque->front_image_path, $cheque->back_image_path]);

        $this->actingAs($this->superAdmin)
            ->get(route('properties.edit', $property))
            ->assertInertia(fn (Assert $page) => $page
                ->has('property.lease.cheques', 8)
                ->where('property.lease.cheques.0.key', 'rent:1')
                ->where('property.lease.cheques.0.cheque_number', '000123')
                ->where('property.lease.hasLockedCheques', false)
            );
    });

    test('records the deposit as an open cheque with no date, apart from the rent cheques', function () {
        $this->travelTo('2026-10-17');
        Storage::fake('local');

        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput([
                'security_deposit' => 20000,
                'deposit_method' => 'cheque',
                'deposit_cheque_number' => '000777',
                'deposit_bank_name' => 'Mashreq',
                'deposit_front_image' => UploadedFile::fake()->image('front.jpg'),
                'deposit_back_image' => UploadedFile::fake()->image('back.jpg'),
            ]))
            ->assertRedirect(route('properties.index'));

        $property = Property::where('code', 'HFM-SNP-01')->sole();
        $lease = $property->headLeases()->sole();

        expect($lease->deposit_method)->toBe('cheque')
            ->and($lease->deposit_cheque_number)->toBe('000777')
            ->and($lease->deposit_bank_name)->toBe('Mashreq')
            ->and($lease->deposit_cheque_date)->toBeNull()
            ->and($lease->cheques()->count())->toBe(8)
            ->and($lease->cheques()->where('purpose', 'security_deposit')->exists())->toBeFalse();

        Storage::disk('local')->assertExists([$lease->deposit_front_image_path, $lease->deposit_back_image_path]);

        $this->actingAs($this->superAdmin)
            ->get(route('properties.edit', $property))
            ->assertInertia(fn (Assert $page) => $page
                ->where('property.deposit_method', 'cheque')
                ->where('property.deposit_cheque_date', null)
                ->where('property.deposit_back_image_url', $lease->depositDetails()['deposit_back_image_url'])
            );

        $this->actingAs($this->superAdmin)->get($lease->depositDetails()['deposit_front_image_url'])->assertOk();
    });

    test('keeps only a receipt photo once the deposit is paid by bank transfer instead of a cheque', function () {
        $this->travelTo('2026-10-17');
        Storage::fake('local');

        $this->actingAs($this->superAdmin)->post(route('properties.store'), validPropertyInput([
            'security_deposit' => 20000,
            'deposit_method' => 'cheque',
            'deposit_cheque_number' => '000777',
            'deposit_cheque_date' => '2026-01-01',
            'deposit_front_image' => UploadedFile::fake()->image('front.jpg'),
            'deposit_back_image' => UploadedFile::fake()->image('back.jpg'),
        ]));
        $property = Property::where('code', 'HFM-SNP-01')->sole();
        $chequePhotos = array_values($property->headLeases()->sole()->only(['deposit_front_image_path', 'deposit_back_image_path']));

        $this->actingAs($this->superAdmin)
            ->put(route('properties.update', $property), validPropertyInput([
                'security_deposit' => 20000,
                'deposit_method' => 'bank_transfer',
                'deposit_cheque_number' => '000777',
                'deposit_front_image' => UploadedFile::fake()->image('transfer.png'),
            ]))
            ->assertRedirect(route('properties.index'));

        $lease = $property->headLeases()->sole();

        expect($lease->deposit_method)->toBe('bank_transfer')
            ->and($lease->deposit_cheque_number)->toBeNull()
            ->and($lease->deposit_cheque_date)->toBeNull()
            ->and($lease->deposit_back_image_path)->toBeNull();

        Storage::disk('local')->assertExists($lease->deposit_front_image_path);
        Storage::disk('local')->assertMissing($chequePhotos);
    });

    test('splits the rent into a number of cheques a year that does not divide twelve months', function () {
        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput(['lease_end_date' => '2026-12-31', 'annual_rent' => 250000, 'payments_per_year' => 5]))
            ->assertRedirect(route('properties.index'));

        $rent = Property::where('code', 'HFM-SNP-01')->sole()->headLeases()->sole()->cheques()->where('purpose', 'rent')->orderBy('sequence')->get();

        expect($rent->map(fn (Cheque $cheque) => [$cheque->period_start->toDateString(), $cheque->period_end->toDateString()])->all())->toBe([
            ['2026-01-01', '2026-02-28'],
            ['2026-03-01', '2026-04-30'],
            ['2026-05-01', '2026-07-31'],
            ['2026-08-01', '2026-09-30'],
            ['2026-10-01', '2026-12-31'],
        ])->and($rent->map(fn (Cheque $cheque) => (float) $cheque->amount)->unique()->values()->all())->toBe([50000.0]);
    });

    test('rejects invalid input', function (array $overrides, string $field) {
        $this->actingAs($this->superAdmin)
            ->post(route('properties.store'), validPropertyInput($overrides))
            ->assertSessionHasErrors($field);

        $this->assertDatabaseMissing('properties', ['name' => 'Sonapur Labour Camp']);
    })->with([
        'missing name' => [['name' => ''], 'name'],
        'code taken in the company' => [['code' => 'HFM-AQZ-01'], 'code'],
        'lease ends before it starts' => [['lease_end_date' => '2025-12-31'], 'lease_end_date'],
        'leased without a landlord' => [['landlord_id' => null], 'landlord_id'],
        'new landlord without a name' => [['landlord_mode' => 'new', 'new_landlord' => ['landlord_type' => 'company', 'name' => '']], 'new_landlord.name'],
        'new landlord of an unknown type' => [['landlord_mode' => 'new', 'new_landlord' => ['landlord_type' => 'trust', 'name' => 'Saeed']], 'new_landlord.landlord_type'],
        'new landlord TRN not 15 digits' => [['landlord_mode' => 'new', 'new_landlord' => ['landlord_type' => 'company', 'name' => 'Saeed', 'tax_registration_number' => '1004567']], 'new_landlord.tax_registration_number'],
        'new landlord with an invalid IBAN' => [['landlord_mode' => 'new', 'new_landlord' => ['landlord_type' => 'company', 'name' => 'Saeed', 'iban' => 'NOT AN IBAN']], 'new_landlord.iban'],
        'short Makani number' => [['makani_number' => '123'], 'makani_number'],
        'overlapping unit batches' => [['units' => ['shops' => [['count' => 3, 'first_number' => 'S-01'], ['count' => 1, 'first_number' => 'S-03']]]], 'units.shops.1.first_number'],
        'unit number without a digit' => [['units' => ['shops' => [['count' => 1, 'first_number' => 'Kiosk']]]], 'units.shops.0.first_number'],
        'apartment batch without bedrooms' => [['units' => ['apartments' => [['count' => 1, 'first_number' => 'A-1', 'bathrooms' => 1]]]], 'units.apartments.0.bedrooms'],
        'document without a file' => [['documents' => [['document_type' => 'insurance_policy']]], 'documents.0.file'],
        'leased without an annual rent' => [['annual_rent' => null], 'annual_rent'],
        'more than twelve cheques a year' => [['payments_per_year' => 13], 'payments_per_year'],
        'missing the required documents' => [['documents' => []], 'documents'],
        'more units than the property holds' => [['total_units' => 2, 'units' => ['shops' => [['count' => 3, 'first_number' => 'S-01']]]], 'total_units'],
        'batch larger than any property' => [['units' => ['shops' => [['count' => 10001, 'first_number' => 'S-01']]]], 'units.shops.0.count'],
        'more than a hundred floors or blocks' => [['units' => ['shops' => array_map(fn (int $floor) => ['count' => 1, 'first_number' => "{$floor}01"], range(1, 101))]], 'units.shops'],
        'negative facility count' => [['kitchens' => -1], 'kitchens'],
        'deposit paid an unknown way' => [['security_deposit' => 20000, 'deposit_method' => 'card'], 'deposit_method'],
    ]);

    test('shows the edit form filled with the property and its documents', function () {
        $property = Property::where('code', 'HFM-JBA-01')->sole();

        $this->actingAs($this->superAdmin)
            ->get(route('properties.edit', $property))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Properties/Form')
                ->where('property.name', 'Jebel Ali Staff Residence')
                ->where('property.lease_end_date', '2028-12-31')
                ->where('property.landlord_id', Landlord::where('name', 'Al Marsa Properties L.L.C.')->value('id'))
                ->has('property.documents', 3)
                ->has('banks')
            );
    });

    test('updates a property, keeping listed documents and removing the rest', function () {
        $property = Property::where('code', 'HFM-JBA-01')->sole();
        $documents = $property->documents()->orderBy('id')->get();

        $this->actingAs($this->superAdmin)
            ->put(route('properties.update', $property), validPropertyInput([
                'name' => 'Jebel Ali Residence',
                'code' => 'HFM-JBA-01',
                'documents' => [[
                    'id' => $documents[0]->id,
                    'document_type' => $documents[0]->document_type,
                    'title' => 'Renewed Ejari',
                ], ...requiredPropertyDocuments()],
            ]))
            ->assertRedirect(route('properties.index'));

        expect($property->refresh()->name)->toBe('Jebel Ali Residence');
        expect($documents[0]->refresh()->title)->toBe('Renewed Ejari')
            ->and($documents[0]->file_url)->not->toBeEmpty();
        $this->assertSoftDeleted($documents[1]);
        $this->assertSoftDeleted($documents[2]);
    });

    test('clears the separate area, street and building, which the full address now holds', function () {
        $property = Property::where('code', 'HFM-JBA-01')->sole();

        $this->actingAs($this->superAdmin)
            ->put(route('properties.update', $property), validPropertyInput([
                'code' => 'HFM-JBA-01',
                'address' => 'Horizon Staff Residence, Street 4, Jebel Ali Industrial Area 1',
                'area' => 'Jebel Ali Industrial Area 1',
                'street' => 'Street 4',
                'building_name' => 'Horizon Staff Residence',
            ]))
            ->assertSessionHasNoErrors();

        expect($property->refresh()->address)->toBe('Horizon Staff Residence, Street 4, Jebel Ali Industrial Area 1')
            ->and($property->only(['area', 'street', 'building_name']))->toBe(['area' => null, 'street' => null, 'building_name' => null]);
    });

    test('hides other companies\' properties', function () {
        $otherProperty = Property::factory()->create();

        $this->actingAs($this->superAdmin)
            ->get(route('properties.edit', $otherProperty))
            ->assertNotFound();

        $this->actingAs($this->superAdmin)
            ->put(route('properties.update', $otherProperty), validPropertyInput())
            ->assertNotFound();
    });
});
