<?php

use App\Models\Apartment;
use App\Models\Client;
use App\Models\Contract;
use App\Models\ContractDocument;
use App\Models\ContractLine;
use App\Models\Occupant;
use App\Models\Property;
use App\Models\Shop;
use App\Models\User;
use Database\Seeders\ClientSeeder;
use Database\Seeders\DatabaseSeeder;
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
    $this->alNoor = Client::where('name', ClientSeeder::AL_NOOR)->sole();
    $this->gulfBuilders = Client::where('name', ClientSeeder::GULF_BUILDERS)->sole();
});

/**
 * A contract renting one apartment for the whole term, at its list price.
 *
 * @return array<string, mixed>
 */
function apartmentContractInput(Client $client, Apartment $apartment, array $overrides = []): array
{
    return [
        'client_id' => $client->id,
        'start_date' => '2026-11-01',
        'end_date' => '2027-10-31',
        'payments_per_year' => 12,
        'payment_terms_days' => 7,
        'security_deposit' => null,
        'monthly_rent' => 5200,
        'people_count' => 4,
        ...$overrides,
        'lines' => [['unit_type' => 'apartment', 'property_id' => $apartment->property_id, 'apartment_id' => $apartment->id]],
    ];
}

/**
 * The submitted form for an existing contract, with its units and rent as they are.
 *
 * @return array<string, mixed>
 */
function existingContractInput(Contract $contract): array
{
    $lines = $contract->lines()->orderBy('id')->get();

    return [
        ...$contract->only(['client_id', 'payments_per_year', 'payment_terms_days', 'security_deposit', 'people_count']),
        'start_date' => $contract->start_date->toDateString(),
        'end_date' => $contract->end_date->toDateString(),
        'monthly_rent' => $lines->sum(fn (ContractLine $line) => (float) $line->monthly_rate),
        'lines' => $lines->map(fn (ContractLine $line) => [
            'id' => $line->id,
            ...$line->only(['unit_type', 'property_id', 'room_id', 'apartment_id', 'shop_id']),
            'start_date' => $line->start_date->toDateString(),
            'end_date' => $line->end_date->toDateString(),
        ])->all(),
    ];
}

describe('clients', function () {
    test('lists the companies with what they owe and the people living under them', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('clients.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Clients/Index')
                ->where('clients.total', 8)
                ->where('summary', [
                    'clients' => 8,
                    'withContracts' => 6,
                    'activeContracts' => 6,
                    'people' => 32,
                    'occupants' => 23,
                    'receivable' => 38100,
                    'overdue' => 38100,
                ])
            );
    });

    test('keeps people renting for themselves off the clients list, even when asked for by type', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('clients.index', ['types' => ['individual'], 'search' => ClientSeeder::RAHUL]))
            ->assertInertia(fn (Assert $page) => $page->where('clients.total', 0));
    });

    test('shows a client with their contracts, the people living under them and their invoices', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('clients.show', $this->gulfBuilders))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Clients/Show')
                ->where('client.balance', 14700)
                ->has('contracts', 1)
                ->where('client.people', 16)
                ->has('invoices', 10)
            );
    });

    test('adds a company client and drops any identity document', function () {
        $this->actingAs($this->superAdmin)
            ->post(route('clients.store'), [
                'client_type' => 'company',
                'name' => 'Skyline Scaffolding L.L.C.',
                'id_type' => 'passport',
                'id_number' => 'X1234567',
                'status' => 'active',
            ])
            ->assertSessionHasNoErrors();

        $client = Client::where('name', 'Skyline Scaffolding L.L.C.')->sole();

        expect($client->company_id)->toBe($this->superAdmin->company_id)
            ->and($client->id_number)->toBeNull();
    });

    test('needs an identity document for an individual', function () {
        $this->actingAs($this->superAdmin)
            ->post(route('clients.store'), ['client_type' => 'individual', 'name' => 'Someone', 'status' => 'active'])
            ->assertSessionHasErrors(['id_type', 'id_number']);
    });

    test('refuses an ID number another client already has', function () {
        $this->actingAs($this->superAdmin)
            ->post(route('clients.store'), [
                'client_type' => 'individual',
                'name' => 'Duplicate',
                'id_type' => 'passport',
                'id_number' => 'P4821937',
                'status' => 'active',
            ])
            ->assertSessionHasErrors('id_number');
    });
});

describe('contracts', function () {
    test('lists contracts with their value and the rooms they hold', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('contracts.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Contracts/Index')
                ->where('contracts.total', 11)
                ->where('summary.active', 9)
                ->where('summary.drafts', 2)
                ->where('summary.monthlyValue', 55700)
                ->where('summary.contractedRooms', 8)
                ->where('summary.contractedCapacity', 30)
                ->where('summary.people', 34)
            );
    });

    test('saves a new contract as active and reserves its apartment until it starts', function () {
        $apartment = $this->alQuoz->apartments()->where('apartment_number', 'C-102')->sole();

        $this->actingAs($this->superAdmin)
            ->post(route('contracts.store'), apartmentContractInput($this->alNoor, $apartment))
            ->assertSessionHasNoErrors();

        $contract = Contract::where('contract_number', 'CTR-2026-0012')->sole();

        expect($contract->status)->toBe('active')
            ->and($contract->signed_on->toDateString())->toBe('2026-10-17')
            ->and($contract->client_id)->toBe($this->alNoor->id)
            ->and($contract->lines()->count())->toBe(1)
            ->and($apartment->refresh()->status)->toBe('reserved');
    });

    test('refuses an apartment already let for the same days', function () {
        $taken = $this->jebelAli->apartments()->where('apartment_number', 'B-401')->sole();

        $this->actingAs($this->superAdmin)
            ->post(route('contracts.store'), apartmentContractInput($this->alNoor, $taken))
            ->assertSessionHasErrors('lines.0.apartment_id');
    });

    test('rents whole rooms only, and never a room another contract holds', function (string $type, string $roomNumber, string $field) {
        $room = $this->alQuoz->rooms()->where('room_number', $roomNumber)->sole();

        $this->actingAs($this->superAdmin)
            ->post(route('contracts.store'), [
                ...apartmentContractInput($this->alNoor, $this->alQuoz->apartments()->first()),
                'lines' => [['unit_type' => $type, 'property_id' => $this->alQuoz->id, 'room_id' => $room->id]],
            ])
            ->assertSessionHasErrors($field);
    })->with([
        'beds instead of a room' => ['bed', '202', 'lines.0.unit_type'],
        'a room another contract holds' => ['room', '101', 'lines.0.room_id'],
    ]);

    test('shares one monthly rent equally between the units and lets each unit at its share', function () {
        $apartment = $this->alQuoz->apartments()->where('apartment_number', 'C-102')->sole();
        $room = $this->alQuoz->rooms()->where('room_number', '202')->sole();
        $room->update(['status' => 'active']);

        $this->actingAs($this->superAdmin)
            ->post(route('contracts.store'), [
                ...apartmentContractInput($this->alNoor, $apartment, ['monthly_rent' => 8000]),
                'lines' => [
                    ['unit_type' => 'apartment', 'property_id' => $this->alQuoz->id, 'apartment_id' => $apartment->id],
                    ['unit_type' => 'room', 'property_id' => $this->alQuoz->id, 'room_id' => $room->id],
                ],
            ])
            ->assertSessionHasNoErrors();

        $lines = Contract::where('contract_number', 'CTR-2026-0012')->sole()->lines()->orderBy('id')->get();

        // The apartment listed at 5,200 and the room for six at 3,300 before.
        expect($lines->map(fn (ContractLine $line) => (float) $line->monthly_rate)->all())->toBe([4000.0, 4000.0])
            ->and((float) $apartment->refresh()->monthly_rent)->toBe(4000.0)
            ->and((float) $room->refresh()->monthly_rent)->toBe(4000.0);
    });

    test('refuses a unit from a different property than the line', function () {
        $jebelAliRoom = $this->jebelAli->rooms()->first();

        $this->actingAs($this->superAdmin)
            ->post(route('contracts.store'), [
                ...apartmentContractInput($this->alNoor, $this->alQuoz->apartments()->first()),
                'lines' => [[
                    'unit_type' => 'room',
                    'property_id' => $this->alQuoz->id,
                    'room_id' => $jebelAliRoom->id,
                    'monthly_rate' => 1000,
                    'vat_rate' => 0,
                    'start_date' => '2026-11-01',
                    'end_date' => '2027-10-31',
                ]],
            ])
            ->assertSessionHasErrors('lines.0.room_id');
    });

    test('a new contract that starts today takes its apartment before any cheque is collected', function () {
        $apartment = $this->alQuoz->apartments()->where('apartment_number', 'C-102')->sole();

        $this->actingAs($this->superAdmin)
            ->post(route('contracts.store'), apartmentContractInput($this->alNoor, $apartment, ['start_date' => '2026-10-17']))
            ->assertSessionHasNoErrors();

        $contract = Contract::where('contract_number', 'CTR-2026-0012')->sole();

        expect($contract->status)->toBe('active')
            ->and($contract->cheques()->where('status', 'pending')->count())->toBe(13)
            ->and($apartment->refresh()->status)->toBe('occupied');
    });

    test('needs the number, bank, amount and both photos of a cheque marked collected', function () {
        $apartment = $this->alQuoz->apartments()->where('apartment_number', 'C-102')->sole();

        $this->actingAs($this->superAdmin)
            ->post(route('contracts.store'), apartmentContractInput($this->alNoor, $apartment, [
                'cheques' => [['key' => 'rent:1', 'cheque_date' => '2026-11-01', 'amount' => '', 'collected' => true]],
            ]))
            ->assertSessionHasErrors(['cheques.0.cheque_number', 'cheques.0.bank_name', 'cheques.0.amount', 'cheques.0.front_image', 'cheques.0.back_image']);

        expect(Contract::where('client_id', $this->alNoor->id)->whereDate('start_date', '2026-11-01')->exists())->toBeFalse();
    });

    test('saves a collected cheque as collected and one not collected as pending, whatever details it has', function () {
        Storage::fake('local');
        $apartment = $this->alQuoz->apartments()->where('apartment_number', 'C-102')->sole();

        $this->actingAs($this->superAdmin)
            ->post(route('contracts.store'), apartmentContractInput($this->alNoor, $apartment, [
                'cheques' => [
                    [
                        'key' => 'rent:1', 'cheque_date' => '2026-11-01', 'amount' => 5200, 'collected' => '1',
                        'cheque_number' => '000123', 'bank_name' => 'Emirates NBD',
                        'front_image' => UploadedFile::fake()->image('front.jpg'), 'back_image' => UploadedFile::fake()->image('back.jpg'),
                    ],
                    ['key' => 'rent:2', 'cheque_date' => '2026-12-01', 'amount' => 5200, 'collected' => '0', 'cheque_number' => '000124', 'bank_name' => 'Emirates NBD'],
                    ['key' => 'rent:3', 'cheque_date' => '2027-01-01', 'amount' => 5200, 'collected' => '0'],
                ],
            ]))
            ->assertSessionHasNoErrors();

        $cheques = Contract::where('contract_number', 'CTR-2026-0012')->sole()->cheques()->get()->keyBy(fn ($cheque) => $cheque->scheduleKey());

        expect($cheques['rent:1']->status)->toBe('received')
            ->and($cheques['rent:1']->front_image_path)->not->toBeNull()
            ->and($cheques['rent:1']->back_image_path)->not->toBeNull()
            ->and($cheques['rent:2']->status)->toBe('pending')
            ->and($cheques['rent:2']->cheque_number)->toBe('000124')
            ->and($cheques['rent:3']->status)->toBe('pending')
            ->and($cheques['rent:3']->cheque_date->toDateString())->toBe('2027-01-01');
    });

    test('keeps a collected cheque\'s photos on edit, and takes it out of hand when marked not collected', function () {
        Storage::fake('local');
        $apartment = $this->alQuoz->apartments()->where('apartment_number', 'C-102')->sole();
        $collected = [
            'key' => 'rent:1', 'cheque_date' => '2026-11-01', 'amount' => 5200, 'collected' => '1',
            'cheque_number' => '000123', 'bank_name' => 'Emirates NBD',
            'front_image' => UploadedFile::fake()->image('front.jpg'), 'back_image' => UploadedFile::fake()->image('back.jpg'),
        ];

        $this->actingAs($this->superAdmin)
            ->post(route('contracts.store'), apartmentContractInput($this->alNoor, $apartment, ['cheques' => [$collected]]))
            ->assertSessionHasNoErrors();

        $contract = Contract::where('contract_number', 'CTR-2026-0012')->sole();
        $sentAgain = ['key' => 'rent:1', 'cheque_date' => '2026-11-01', 'amount' => 5200];

        $this->put(route('contracts.update', $contract), [...existingContractInput($contract), 'cheques' => [[...$sentAgain, 'collected' => '1']]])
            ->assertSessionHasNoErrors();

        expect($contract->cheques()->where('sequence', 1)->sole()->status)->toBe('received');

        $this->put(route('contracts.update', $contract), [...existingContractInput($contract), 'cheques' => [[...$sentAgain, 'collected' => '0']]])
            ->assertSessionHasNoErrors();

        $cheque = $contract->cheques()->where('sequence', 1)->sole();

        expect($cheque->status)->toBe('pending')
            ->and($cheque->cheque_number)->toBe('000123');
    });

    test('a new contract takes a whole room for the number of people it is for, without anyone checking in', function () {
        $room = $this->alQuoz->rooms()->where('room_number', '202')->sole();
        $room->update(['status' => 'active']);

        $this->actingAs($this->superAdmin)
            ->post(route('contracts.store'), [
                ...apartmentContractInput($this->alNoor, $this->alQuoz->apartments()->first(), ['start_date' => '2026-10-17', 'monthly_rent' => 3300]),
                'lines' => [['unit_type' => 'room', 'property_id' => $this->alQuoz->id, 'room_id' => $room->id]],
            ])
            ->assertSessionHasNoErrors();

        expect(Contract::where('contract_number', 'CTR-2026-0012')->value('people_count'))->toBe(4)
            ->and($room->refresh()->is_occupied)->toBeTrue();
    });

    test('saving a renewal puts it in force', function () {
        $contract = Contract::where('contract_number', 'CTR-2026-0004')->sole();
        $this->actingAs($this->superAdmin)->post(route('contracts.renew', $contract));
        $renewal = $contract->renewal()->sole();

        $this->actingAs($this->superAdmin)
            ->put(route('contracts.update', $renewal), existingContractInput($renewal))
            ->assertSessionHasNoErrors();

        expect($renewal->refresh()->status)->toBe('active');
    });

    test('activating a contract that starts later keeps its shop reserved', function () {
        $draft = Contract::where('contract_number', 'CTR-2026-0011')->sole();

        $this->actingAs($this->superAdmin)->post(route('contracts.activate', $draft))->assertSessionHasNoErrors();

        expect($draft->refresh()->status)->toBe('active')
            ->and(Shop::whereKey($draft->lines()->value('shop_id'))->value('status'))->toBe('reserved');
    });

    test('only a draft can be activated', function () {
        $active = Contract::where('contract_number', 'CTR-2026-0001')->sole();

        $this->actingAs($this->superAdmin)->post(route('contracts.activate', $active))->assertSessionHasErrors('status');
    });

    test('terminating a contract frees its units', function () {
        $contract = Contract::where('contract_number', 'CTR-2026-0003')->sole();

        $this->actingAs($this->superAdmin)
            ->post(route('contracts.terminate', $contract), ['terminated_on' => '2026-10-17', 'termination_reason' => 'Staff moved to a new site'])
            ->assertSessionHasNoErrors();

        expect($contract->refresh()->status)->toBe('terminated')
            ->and($this->jebelAli->rooms()->where('room_number', '103')->value('is_occupied'))->toBeFalse()
            ->and($this->jebelAli->apartments()->where('apartment_number', 'B-401')->value('status'))->toBe('vacant');
    });

    test('renewing a contract starts a draft for the next term', function () {
        $contract = Contract::where('contract_number', 'CTR-2026-0004')->sole();

        $response = $this->actingAs($this->superAdmin)->post(route('contracts.renew', $contract));

        $renewal = $contract->renewal()->sole();

        $response->assertRedirect(route('contracts.edit', $renewal));

        expect($renewal->status)->toBe('draft')
            ->and($renewal->start_date->toDateString())->toBe('2027-12-01')
            ->and($renewal->end_date->toDateString())->toBe('2029-05-31')
            ->and($renewal->lines()->count())->toBe(1);
    });

    test('updates the contract\'s monthly rent and what its unit is let at', function () {
        $contract = Contract::where('contract_number', 'CTR-2026-0006')->sole();
        $input = [...existingContractInput($contract), 'monthly_rent' => 3900];

        $this->actingAs($this->superAdmin)->put(route('contracts.update', $contract), $input)->assertSessionHasNoErrors();

        $line = $contract->lines()->sole();

        expect((float) $line->monthly_rate)->toBe(3900.0)
            ->and((float) ($line->room ?? $line->apartment ?? $line->shop)->monthly_rent)->toBe(3900.0);
    });

    test('drops a unit from a contract and frees it, as nobody checks in to it', function () {
        $apartment = $this->alQuoz->apartments()->where('apartment_number', 'C-102')->sole();
        $room = $this->alQuoz->rooms()->where('room_number', '202')->sole();
        $room->update(['status' => 'active']);

        $this->actingAs($this->superAdmin)->post(route('contracts.store'), [
            ...apartmentContractInput($this->alNoor, $apartment, ['start_date' => '2026-10-17', 'monthly_rent' => 8000]),
            'lines' => [
                ['unit_type' => 'apartment', 'property_id' => $this->alQuoz->id, 'apartment_id' => $apartment->id],
                ['unit_type' => 'room', 'property_id' => $this->alQuoz->id, 'room_id' => $room->id],
            ],
        ]);
        $contract = Contract::where('contract_number', 'CTR-2026-0012')->sole();
        $input = existingContractInput($contract);
        $input['lines'] = array_values(array_filter($input['lines'], fn (array $line) => $line['unit_type'] === 'apartment'));

        $this->actingAs($this->superAdmin)->put(route('contracts.update', $contract), $input)->assertSessionHasNoErrors();

        expect($contract->lines()->count())->toBe(1)
            ->and($room->refresh()->is_occupied)->toBeFalse();
    });

    test('cannot be for fewer people than are already on it', function () {
        $contract = Contract::where('contract_number', 'CTR-2026-0006')->sole();
        Occupant::factory()->on($contract)->count(2)->create();

        $this->actingAs($this->superAdmin)
            ->put(route('contracts.update', $contract), [...existingContractInput($contract), 'people_count' => 1])
            ->assertSessionHasErrors(['people_count' => '2 people are already on this contract, so it must be for at least 2.']);
    });

    test('hides other companies\' contracts', function () {
        $other = Contract::factory()->create();

        $this->actingAs($this->superAdmin)->get(route('contracts.show', $other))->assertNotFound();
        $this->actingAs($this->superAdmin)->get(route('contracts.edit', $other))->assertNotFound();
        $this->actingAs($this->superAdmin)->post(route('contracts.activate', $other))->assertNotFound();
        $this->actingAs($this->superAdmin)->post(route('contracts.terminate', $other), ['terminated_on' => '2026-10-17'])->assertNotFound();
    });

    test('cannot make a contract for another company\'s client', function () {
        $otherClient = Client::factory()->create();
        $apartment = $this->alQuoz->apartments()->where('apartment_number', 'C-102')->sole();

        $this->actingAs($this->superAdmin)
            ->post(route('contracts.store'), apartmentContractInput($otherClient, $apartment))
            ->assertSessionHasErrors('client_id');
    });
});

test('adds a contract for a client created on the contract form, with its documents', function () {
    Storage::fake('public');
    $apartment = $this->alQuoz->apartments()->where('apartment_number', 'C-102')->sole();
    $newClient = [
        'client_type' => 'company',
        'name' => 'Falcon Logistics L.L.C.',
        'phone' => '+971 55 120 3344',
        'trade_license_number' => 'TL-889922',
        'tax_registration_number' => '100778899000003',
        'address' => 'Warehouse 14, Al Quoz Industrial 3, Dubai',
        'id_type' => 'emirates_id',
    ];

    $this->actingAs($this->superAdmin)
        ->post(route('contracts.store'), apartmentContractInput($this->alNoor, $apartment, [
            'client_mode' => 'new',
            'new_client' => [...$newClient, 'tax_registration_number' => '1007788'],
        ]))
        ->assertSessionHasErrors('new_client.tax_registration_number');

    $this->actingAs($this->superAdmin)
        ->post(route('contracts.store'), apartmentContractInput($this->alNoor, $apartment, [
            'client_mode' => 'new',
            'new_client' => $newClient,
            'documents' => [['document_type' => 'trade_license', 'file' => UploadedFile::fake()->create('licence.pdf', 100, 'application/pdf')]],
        ]))
        ->assertSessionHasNoErrors();

    $contract = Contract::where('contract_number', 'CTR-2026-0012')->sole();
    $document = $contract->documents()->sole();

    expect($contract->client->name)->toBe('Falcon Logistics L.L.C.')
        ->and($contract->client->only(['phone', 'tax_registration_number', 'address']))->toBe(['phone' => '+971 55 120 3344', 'tax_registration_number' => '100778899000003', 'address' => 'Warehouse 14, Al Quoz Industrial 3, Dubai'])
        ->and($contract->client->id_type)->toBeNull()
        ->and($contract->client->company_id)->toBe($this->superAdmin->company_id)
        ->and($contract->client->status)->toBe('active')
        ->and($document->document_type)->toBe('trade_license');
    Storage::disk('public')->assertExists(str_replace('/storage/', '', $document->file_url));
});

test('makes contracts with a person too, a new one or one on file', function () {
    $apartment = $this->alQuoz->apartments()->where('apartment_number', 'C-102')->sole();
    $person = Client::where('name', ClientSeeder::RAHUL)->sole();
    $newPerson = ['client_type' => 'individual', 'name' => 'Omar Haddad', 'phone' => '+971 50 445 1290', 'id_type' => 'passport', 'id_number' => 'P1234567', 'nationality' => 'Jordanian'];

    $this->actingAs($this->superAdmin)
        ->post(route('contracts.store'), apartmentContractInput($this->alNoor, $apartment, [
            'client_mode' => 'new',
            'new_client' => ['client_type' => 'individual', 'name' => 'Omar Haddad'],
        ]))
        ->assertSessionHasErrors(['new_client.phone', 'new_client.id_type', 'new_client.id_number']);

    $this->actingAs($this->superAdmin)
        ->post(route('contracts.store'), apartmentContractInput($this->alNoor, $apartment, ['client_mode' => 'new', 'new_client' => $newPerson]))
        ->assertSessionHasNoErrors();

    $this->actingAs($this->superAdmin)
        ->post(route('contracts.store'), apartmentContractInput($person, $apartment, ['client_mode' => 'existing', 'start_date' => '2027-11-01', 'end_date' => '2028-10-31']))
        ->assertSessionHasNoErrors();

    $omar = Client::where('name', 'Omar Haddad')->sole();

    expect($omar->only(['client_type', 'phone', 'id_type', 'id_number', 'nationality', 'status']))
        ->toBe(['client_type' => 'individual', 'phone' => '+971 50 445 1290', 'id_type' => 'passport', 'id_number' => 'P1234567', 'nationality' => 'Jordanian', 'status' => 'active'])
        ->and($omar->contracts()->sole()->lines()->sole()->apartment_id)->toBe($apartment->id)
        ->and($person->contracts()->whereDate('start_date', '2027-11-01')->exists())->toBeTrue();
});

test('shows which clients rent which units of a property', function () {
    $this->actingAs($this->superAdmin)
        ->get(route('properties.show', $this->alQuoz))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Properties/Show')
            ->where('property.code', PropertySeeder::AL_QUOZ)
            ->has('clients', 5)
            ->where('clients.0.name', ClientSeeder::GULF_BUILDERS)
            ->where('clients.0.rooms', 2)
            ->where('clients.0.apartments', 1)
            ->where('clients.0.monthly', 14700)
            ->where('clients.1.name', ClientSeeder::AL_NOOR)
            ->where('clients.1.rooms', 2)
            ->where('clients.2.name', ClientSeeder::MINI_MART)
            ->where('clients.2.shops', 1)
        );
});

test('lists the contracts renting a property with only what they rent there', function () {
    $contract = Contract::where('contract_number', 'CTR-2026-0001')->sole();
    ContractLine::factory()->for($contract)->create([
        'property_id' => $this->jebelAli->id,
        'unit_type' => 'shop',
        'shop_id' => $this->jebelAli->shops()->where('shop_number', 'G-02')->value('id'),
        'monthly_rate' => 6100,
    ]);

    $this->actingAs($this->superAdmin)
        ->get(route('properties.show', $this->alQuoz))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->has('contracts', 5)
            ->where('contracts.0.number', 'CTR-2026-0008')
            ->where('contracts.3.number', 'CTR-2026-0001')
            ->where('contracts.3.client.name', ClientSeeder::GULF_BUILDERS)
            ->where('contracts.3.units', ['rooms' => 2, 'apartments' => 1, 'shops' => 0])
            ->where('contracts.3.monthlyValue', 14700)
            ->where('contracts.4.number', 'CTR-2026-0011')
            ->where('contracts.4.status', 'draft')
        );

    $this->actingAs($this->superAdmin)
        ->get(route('properties.show', $this->jebelAli))
        ->assertInertia(fn (Assert $page) => $page
            ->has('contracts', 7)
            ->where('contracts.5.number', 'CTR-2026-0001')
            ->where('contracts.5.units', ['rooms' => 0, 'apartments' => 0, 'shops' => 1])
            ->where('contracts.5.monthlyValue', 6100)
        );
});

test('lists only the rooms a client holds when filtered by client', function () {
    $this->actingAs($this->superAdmin)
        ->get(route('rooms.index', ['clients' => [$this->gulfBuilders->id]]))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('rooms.total', 2)
            ->where('filters.clients', [(string) $this->gulfBuilders->id])
        );
});

test('shows a client\'s contract documents on the client page', function () {
    $contract = Contract::where('contract_number', 'CTR-2026-0001')->sole();
    ContractDocument::factory()->for($contract)->create(['document_type' => 'signed_contract']);

    $this->actingAs($this->superAdmin)
        ->get(route('clients.show', $this->gulfBuilders))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->has('documents', 1)
            ->where('documents.0.document_type', 'signed_contract')
            ->where('documents.0.contract.number', 'CTR-2026-0001')
        );
});

test('shows the contract\'s client, lines and documents on its edit page', function () {
    $contract = Contract::where('contract_number', 'CTR-2026-0001')->sole();
    ContractDocument::factory()->for($contract)->create(['document_type' => 'signed_contract']);

    $this->actingAs($this->superAdmin)
        ->get(route('contracts.edit', $contract))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Contracts/Form')
            ->where('contract.client.name', ClientSeeder::GULF_BUILDERS)
            ->has('contract.lines', 3)
            ->has('contract.documents', 1)
            ->where('contract.people_count', $contract->people_count)
            ->where('contract.occupants', $contract->occupants()->count())
            ->has('contract.balance')
        );
});

test('shows what a client rents across their live contracts', function () {
    $this->actingAs($this->superAdmin)
        ->get(route('clients.show', $this->gulfBuilders))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->has('holdings', 3)
            ->where('holdings.0.property.code', PropertySeeder::AL_QUOZ)
            ->where('holdings.0.capacity', 8)
            ->where('holdings.0.contract.number', 'CTR-2026-0001')
        );
});
