<?php

use App\Models\Apartment;
use App\Models\Cheque;
use App\Models\ChequeStatus;
use App\Models\Client;
use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\Deposit;
use App\Models\Occupant;
use App\Models\RentalPayment;
use App\Models\Room;
use App\Models\RoomRental;
use App\Models\Shop;
use App\Models\User;
use Carbon\CarbonImmutable;
use Database\Seeders\PortfolioSeeder;
use Database\Seeders\PropertySeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(10, 0));
    $this->seed(PortfolioSeeder::class);
    Storage::fake(Cheque::IMAGE_DISK);

    $this->admin = User::where('email', 'omar.rahman@horizonfm.test')->sole();
    $this->company = Company::findOrFail($this->admin->company_id);
    $this->room = fn (string $property, string $number) => $this->company->properties()->where('code', $property)->sole()->rooms()->where('room_number', $number)->sole();
    // A single room and a twin room at Jebel Ali, and a room for four at Al Quoz.
    $this->privateRoom = ($this->room)(PropertySeeder::JEBEL_ALI, '102');
    $this->twinRoom = ($this->room)(PropertySeeder::JEBEL_ALI, '103');
    $this->dormRoom = ($this->room)(PropertySeeder::AL_QUOZ, '103');
});

/**
 * A new company renting both Jebel Ali rooms from the start of October.
 *
 * @return array<string, mixed>
 */
function rentalInput(array $overrides = []): array
{
    return [
        'client_mode' => 'new',
        'client_type' => 'company',
        'new_client' => ['name' => 'BrightPath Events L.L.C.', 'phone' => '+971 55 120 3344'],
        'property_id' => test()->privateRoom->property_id,
        'room_ids' => [test()->privateRoom->id, test()->twinRoom->id],
        'start_date' => '2026-10-01',
        'monthly_rent' => 3700,
        'security_deposit' => 3700,
        'people_count' => 3,
        'first_payment' => 'later',
        ...$overrides,
    ];
}

/**
 * A company renting `$rooms` (or other units) short-term, with a rent receipt for `$paid` and a deposit of `$depositPaid` received.
 *
 * @param  Room|Apartment|Shop|list<Room|Apartment|Shop>  $rooms
 */
function rentedRooms(Room|Apartment|Shop|array $rooms, array $attributes = [], float $paid = 0, float $depositPaid = 0): RoomRental
{
    $rental = RoomRental::factory()->forRooms(...(is_array($rooms) ? $rooms : [$rooms]))->create($attributes);

    if ($paid > 0) {
        $rental->recordPayment(['paid_on' => $rental->start_date, 'amount' => $paid, 'purpose' => 'rent', 'method' => 'cash']);
    }

    if ($depositPaid > 0) {
        Deposit::factory()->forAgreement($rental, $rental->property_id)->create(['amount' => $depositPaid, 'received_on' => $rental->start_date]);
    }

    return $rental;
}

describe('renting rooms short-term', function () {
    test('rents whole rooms to a new company until the rental is ended, taking them without checking anyone in', function () {
        $response = $this->actingAs($this->admin)->post(route('rentals.store'), rentalInput());

        $rental = RoomRental::sole();
        $response->assertSessionHasNoErrors()
            ->assertRedirect(route('rentals.show', $rental))
            ->assertSessionHas('success', 'RNT-2026-0001 was created: BrightPath Events L.L.C. rents rooms 102, 103 from 1 Oct 2026 until the rental is ended. Record their first payment.');

        expect($rental->status)->toBe('active')
            ->and($rental->client->only(['client_type', 'name', 'phone']))->toBe(['client_type' => 'company', 'name' => 'BrightPath Events L.L.C.', 'phone' => '+971 55 120 3344'])
            ->and($rental->property_id)->toBe($this->privateRoom->property_id)
            ->and($rental->rooms()->pluck('rooms.id')->sort()->values()->all())->toBe([$this->privateRoom->id, $this->twinRoom->id])
            ->and($rental->lastDay())->toBeNull()
            ->and($rental->people_count)->toBe(3)
            ->and($this->privateRoom->refresh()->is_occupied)->toBeTrue();
    });

    test('records the first month by transfer with its screenshot and a cash deposit as paid now, with the new company’s other details', function () {
        $this->actingAs($this->admin)
            ->post(route('rentals.store'), rentalInput([
                'new_client' => [...rentalInput()['new_client'], 'contact_person_name' => 'Leila Haddad', 'email' => 'ops@brightpath.test', 'trade_license_number' => 'CN-5521870', 'tax_registration_number' => '100778899000003'],
                'first_payment' => 'now',
                'payment_method' => 'bank_transfer',
                'payment_reference' => 'TRF-88120',
                'deposit_payment' => 'cash',
                ...proofPhotos('deposit'),
                ...proofPhotos('payment'),
            ]))
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success', fn (string $message) => str_ends_with($message, 'until the rental is ended. The first month’s rent is recorded as paid.'));

        $rental = RoomRental::sole();
        $rent = RentalPayment::where('purpose', 'rent')->sole();

        expect($rental->client->only(['contact_person_name', 'email', 'trade_license_number', 'tax_registration_number', 'address']))
            ->toBe(['contact_person_name' => 'Leila Haddad', 'email' => 'ops@brightpath.test', 'trade_license_number' => 'CN-5521870', 'tax_registration_number' => '100778899000003', 'address' => null])
            ->and((float) $rent->amount)->toBe(3700.0)
            ->and($rent->only(['method', 'reference']))->toBe(['method' => 'bank_transfer', 'reference' => 'TRF-88120'])
            ->and($rent->paid_on->toDateString())->toBe('2026-10-17')
            ->and($rent->period_end->toDateString())->toBe('2026-10-31')
            ->and($rental->depositStanding()['paid'])->toBe(3700.0)
            ->and($rental->rentStanding()['nextDue']->toDateString())->toBe('2026-11-01');
        Storage::disk(Cheque::IMAGE_DISK)->assertExists($rent->proof_image_path);

        $this->actingAs($this->admin)
            ->get(route('rental-payments.show', $rent))
            ->assertInertia(fn (Assert $page) => $page->where('payment.proofImageUrl', $rent->proofImageUrl()));
        $this->actingAs($this->admin)->get($rent->proofImageUrl())->assertOk();

        $this->actingAs($this->admin)
            ->post(route('rentals.store'), rentalInput(['room_ids' => [$this->dormRoom->id], 'property_id' => $this->dormRoom->property_id, 'first_payment' => 'now', 'payment_method' => null]))
            ->assertSessionHasErrors('payment_method');
    });

    test('records the first month an admin takes in cash as a receipt handed over at once, and the deposit on its own', function () {
        $this->actingAs($this->admin)
            ->post(route('rentals.store'), rentalInput(['first_payment' => 'now', 'payment_method' => 'cash', 'deposit_payment' => 'cash', ...proofPhotos('deposit'), ...proofPhotos('payment')]))
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success', fn (string $message) => str_ends_with($message, 'The first month’s rent is recorded as paid.'));

        $receipts = RentalPayment::orderBy('id')->get();

        expect($receipts->pluck('purpose')->all())->toBe(['rent'])
            ->and($receipts->pluck('method')->unique()->all())->toBe(['cash'])
            ->and($receipts->every(fn (RentalPayment $receipt) => $receipt->awaitsHandover()))->toBeFalse()
            ->and($receipts->map->only(['cash_holder', 'handed_over_to'])->all())->toBe([['cash_holder' => 'admin', 'handed_over_to' => $this->admin->id]])
            ->and(Cheque::count())->toBe(0)
            ->and(RoomRental::sole()->rentStanding()['nextDue']->toDateString())->toBe('2026-11-01');
    });

    test('takes a cheque for the first month in submitted with both sides photographed, a deposit cheque on the deposit alone, but not a card', function () {
        $byCheque = ['first_payment' => 'now', 'payment_method' => 'cheque', 'cheque_number' => '204417', 'bank_name' => 'Emirates NBD', 'cheque_date' => '2026-10-17', 'deposit_payment' => 'cheque', 'deposit_cheque_number' => '204418', 'deposit_bank_name' => 'Emirates NBD', 'deposit_cheque_date' => '2026-10-17', ...proofPhotos('deposit', 'cheque'), ...proofPhotos('payment', 'cheque')];

        $this->actingAs($this->admin)
            ->post(route('rentals.store'), rentalInput(['first_payment' => 'now', 'payment_method' => 'card']))
            ->assertSessionHasErrors('payment_method');

        $this->actingAs($this->admin)
            ->post(route('rentals.store'), rentalInput([...$byCheque, 'deposit_cheque_number' => null, 'bank_name' => null]))
            ->assertSessionHasErrors(['deposit_cheque_number', 'bank_name']);

        $this->actingAs($this->admin)
            ->post(route('rentals.store'), rentalInput($byCheque))
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success', fn (string $message) => str_ends_with($message, 'The cheque for the first month’s rent was submitted; an admin approves it on the property’s payments page.'));

        $rental = RoomRental::sole();

        expect(RentalPayment::count())->toBe(0)
            ->and($rental->rentStanding()['paid'])->toBe(0.0)
            ->and($rental->cheques()->orderBy('purpose')->get()->map(fn (Cheque $cheque) => [$cheque->purpose, $cheque->cheque_number, $cheque->bank_name, $cheque->account_holder, (float) $cheque->amount, $cheque->cheque_date->toDateString()])->all())
            ->toBe([
                ['rent', '204417', 'Emirates NBD', 'BrightPath Events L.L.C.', 3700.0, '2026-10-17'],
            ])
            ->and($rental->cheques()->sole()->status)->toBe('deposited')
            ->and($rental->deposit()->sole()->only(['method', 'cheque_number', 'bank_name']))->toBe(['method' => 'cheque', 'cheque_number' => '204418', 'bank_name' => 'Emirates NBD']);
        Storage::disk(Cheque::IMAGE_DISK)->assertExists([$rental->cheques()->sole()->front_image_path, $rental->cheques()->sole()->back_image_path]);
    });

    test('asks for proof of the first month paid now', function (string $method, bool $hasFront, string $field, string $message) {
        $this->actingAs($this->admin)
            ->post(route('rentals.store'), rentalInput([
                'first_payment' => 'now',
                'payment_method' => $method,
                'cheque_number' => '204417',
                'bank_name' => 'Emirates NBD',
                'cheque_date' => '2026-10-17',
                ...($hasFront ? ['payment_front_image' => UploadedFile::fake()->image('front.jpg')] : []),
            ]))
            ->assertSessionHasErrors([$field => $message]);

        expect(RoomRental::count())->toBe(0);
    })->with([
        'a photo of the cash receipt' => ['cash', false, 'payment_front_image', 'Add a photo of the rent receipt.'],
        'a screenshot of the transfer' => ['bank_transfer', false, 'payment_front_image', 'Add a screenshot of the rent transfer.'],
        'the front of the cheque' => ['cheque', false, 'payment_front_image', 'Add a photo of the front of the rent cheque.'],
        'the back of the cheque' => ['cheque', true, 'payment_back_image', 'Add a photo of the back of the rent cheque.'],
    ]);

    test('lets each room at an equal share of the monthly rent, and at its new share when the rent changes', function () {
        $rooms = [($this->room)(PropertySeeder::JEBEL_ALI, '101'), $this->privateRoom, $this->twinRoom];
        $rents = fn () => array_map(fn (Room $room) => (float) $room->refresh()->monthly_rent, $rooms);

        $this->actingAs($this->admin)
            ->post(route('rentals.store'), rentalInput(['room_ids' => array_map(fn (Room $room) => $room->id, $rooms), 'monthly_rent' => 5000]))
            ->assertSessionHasNoErrors();

        expect($rents())->toBe([1666.67, 1666.67, 1666.66]);

        $this->actingAs($this->admin)
            ->put(route('rentals.update', RoomRental::sole()), ['monthly_rent' => 6000, 'security_deposit' => 3700, 'start_date' => '2026-10-01', 'people_count' => 3])
            ->assertSessionHasNoErrors();

        expect($rents())->toBe([2000.0, 2000.0, 2000.0]);
    });

    test('rents to a company or a person already on file', function () {
        $company = Client::factory()->create(['company_id' => $this->company->id]);
        $person = Client::factory()->individual()->create(['company_id' => $this->company->id]);

        $this->actingAs($this->admin)
            ->post(route('rentals.store'), rentalInput(['client_mode' => 'existing', 'client_id' => $company->id, 'room_ids' => [$this->privateRoom->id]]))
            ->assertSessionHasNoErrors();

        $this->actingAs($this->admin)
            ->post(route('rentals.store'), rentalInput(['client_mode' => 'existing', 'client_type' => 'individual', 'client_id' => $person->id, 'room_ids' => [$this->twinRoom->id]]))
            ->assertSessionHasNoErrors();

        expect(RoomRental::orderBy('id')->pluck('client_id')->all())->toBe([$company->id, $person->id])
            ->and(Client::count())->toBe(2);
    });

    test('rents rooms to a new person by their name, phone and ID, keeping company details off them', function () {
        $person = ['name' => 'Grace Wanjiru', 'phone' => '+971 50 771 2045', 'id_type' => 'emirates_id', 'id_number' => '784-1990-1234567-1', 'nationality' => 'Kenyan'];

        $this->actingAs($this->admin)
            ->post(route('rentals.store'), rentalInput(['client_type' => 'individual', 'new_client' => [...$person, 'id_number' => '']]))
            ->assertSessionHasErrors(['new_client.id_number' => 'The ID number field is required.']);

        $this->actingAs($this->admin)
            ->post(route('rentals.store'), rentalInput(['client_type' => 'individual', 'new_client' => [...$person, 'trade_license_number' => 'CN-5521870', 'contact_person_name' => 'Someone']]))
            ->assertSessionHasNoErrors()
            ->assertRedirect(route('rentals.show', RoomRental::sole()));

        $client = RoomRental::sole()->client;

        expect($client->client_type)->toBe('individual')
            ->and($client->only(['name', 'phone', 'id_type', 'id_number', 'nationality', 'trade_license_number', 'contact_person_name', 'status']))
            ->toBe([...$person, 'trade_license_number' => null, 'contact_person_name' => null, 'status' => 'active'])
            ->and(RoomRental::sole()->rooms()->count())->toBe(2);

        $this->actingAs($this->admin)
            ->post(route('rentals.store'), rentalInput(['client_type' => 'individual', 'new_client' => $person, 'room_ids' => [$this->dormRoom->id], 'property_id' => $this->dormRoom->property_id]))
            ->assertSessionHasErrors(['new_client.id_number' => 'A client with this ID number is already on file. Choose them as an existing person.']);
    });

    test('refuses rooms a contract or another rental holds, and rooms in another property', function () {
        $contract = Contract::factory()->active()->create(['client_id' => Client::factory()->create(['company_id' => $this->company->id])->id]);
        ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $this->privateRoom->property_id, 'room_id' => $this->privateRoom->id, 'unit_type' => 'room']);

        $this->actingAs($this->admin)
            ->post(route('rentals.store'), rentalInput())
            ->assertSessionHasErrors(['room_ids' => 'Room 102 is no longer free. Choose another.']);

        rentedRooms($this->twinRoom, ['start_date' => '2026-10-01']);

        $this->actingAs($this->admin)
            ->post(route('rentals.store'), rentalInput(['room_ids' => [$this->twinRoom->id]]))
            ->assertSessionHasErrors(['room_ids' => 'Room 103 is no longer free. Choose another.']);

        $this->actingAs($this->admin)
            ->post(route('rentals.store'), rentalInput(['room_ids' => [$this->dormRoom->id]]))
            ->assertSessionHasErrors(['room_ids' => 'Choose rooms in this property.']);
    });

    test('keeps rooms held short-term out of contracts', function () {
        $rental = rentedRooms($this->dormRoom, ['start_date' => '2026-10-01']);
        $client = Client::factory()->create(['company_id' => $this->company->id]);
        $dates = ['start_date' => '2026-11-01', 'end_date' => '2027-10-31'];

        $this->actingAs($this->admin)
            ->post(route('contracts.store'), [
                'client_id' => $client->id,
                ...$dates,
                'payments_per_year' => 12,
                'payment_terms_days' => 7,
                'monthly_rent' => 2400,
                'people_count' => 4,
                'lines' => [['unit_type' => 'room', 'property_id' => $this->dormRoom->property_id, 'room_id' => $this->dormRoom->id]],
            ])
            ->assertSessionHasErrors(['lines.0.room_id' => "Rented short-term under {$rental->rental_number}."]);
    });

    test('shows which rooms of which property a rental holds, and a contract its rooms the same way', function () {
        $this->privateRoom->update(['block' => 'B', 'floor_number' => 2]);
        $this->dormRoom->update(['block' => null, 'floor_number' => 0]);
        $rental = rentedRooms([$this->privateRoom, $this->twinRoom]);
        $contract = Contract::factory()->active()->create(['client_id' => Client::factory()->create(['company_id' => $this->company->id])]);
        ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $this->dormRoom->property_id, 'room_id' => $this->dormRoom->id]);

        $this->actingAs($this->admin)
            ->get(route('rentals.show', $rental))
            ->assertInertia(fn (Assert $page) => $page
                ->where('rental.property.id', $this->privateRoom->property_id)
                ->where('rental.rooms.0', ['id' => $this->privateRoom->id, 'number' => '102', 'capacity' => $this->privateRoom->capacity, 'block' => 'B', 'floor' => 2])
                ->where('rental.rooms.1.number', '103')
            );

        $this->actingAs($this->admin)
            ->get(route('contracts.show', $contract))
            ->assertInertia(fn (Assert $page) => $page
                ->has('lines', 1)
                ->where('lines.0.property.id', $this->dormRoom->property_id)
                ->where('lines.0.roomNumber', '103')
                ->where('lines.0.roomBlock', null)
                ->where('lines.0.roomFloor', 0)
            );
    });

    test('shows the form with the free rooms of each property, and frees rooms once the rental is ended', function () {
        rentedRooms($this->privateRoom, ['start_date' => '2026-07-01']);
        rentedRooms($this->twinRoom, ['start_date' => '2026-07-01'])->end(CarbonImmutable::parse('2026-09-30'));

        $this->actingAs($this->admin)
            ->get(route('rentals.create', ['room' => $this->twinRoom->id]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Rentals/Form')
                ->where('defaults.property_id', $this->twinRoom->property_id)
                ->where('defaults.room_ids', [$this->twinRoom->id])
                ->where('properties', function ($properties) {
                    $rooms = collect(collect($properties)->firstWhere('id', $this->privateRoom->property_id)['rooms'])->pluck('id');

                    return $rooms->contains($this->twinRoom->id) && $rooms->doesntContain($this->privateRoom->id);
                })
            );
    });

    test('opens the form on a person on file, or on a new person', function () {
        $person = Client::factory()->individual()->create(['company_id' => $this->company->id]);

        $this->actingAs($this->admin)
            ->get(route('rentals.create', ['client' => $person->id]))
            ->assertInertia(fn (Assert $page) => $page
                ->where('defaults.client_type', 'individual')
                ->where('defaults.client_id', $person->id)
                ->where('clients.0.type', 'individual')
            );

        $this->actingAs($this->admin)
            ->get(route('rentals.create', ['type' => 'individual']))
            ->assertInertia(fn (Assert $page) => $page->where('defaults.client_type', 'individual')->where('defaults.client_id', null));
    });
});

describe('renting apartments and shops short-term', function () {
    beforeEach(function () {
        $this->apartment = Apartment::factory()->create(['property_id' => $this->privateRoom->property_id, 'apartment_number' => 'Z-1', 'status' => 'vacant', 'max_occupants' => 4, 'monthly_rent' => 2000]);
        $this->shop = Shop::factory()->create(['property_id' => $this->privateRoom->property_id, 'shop_number' => 'Z-9', 'status' => 'vacant', 'monthly_rent' => 6000]);
        $this->privateRoom->update(['monthly_rent' => 1000]);
        $this->unitsInput = fn (array $overrides = []) => rentalInput(['room_ids' => [$this->privateRoom->id], 'apartment_ids' => [$this->apartment->id], 'shop_ids' => [$this->shop->id], 'monthly_rent' => 4500, ...$overrides]);
    });

    test('rents a room, an apartment and a shop together, each let at its share by its own rent, and frees them once ended', function () {
        $this->actingAs($this->admin)
            ->post(route('rentals.store'), ($this->unitsInput)())
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success', fn (string $message) => str_contains($message, 'rents room 102, apartment Z-1 and shop Z-9 from'));

        $rental = RoomRental::sole();
        $rental->client->update(['email' => 'renter@example.test']);

        expect($rental->units())->toHaveCount(3)
            ->and($this->apartment->fresh()->only(['status', 'monthly_rent']))->toBe(['status' => 'occupied', 'monthly_rent' => '1000.00'])
            ->and($this->shop->fresh()->only(['status', 'monthly_rent']))->toBe(['status' => 'occupied', 'monthly_rent' => '3000.00'])
            ->and($this->privateRoom->fresh()->is_occupied)->toBeTrue()
            ->and((float) $this->privateRoom->fresh()->monthly_rent)->toBe(500.0)
            ->and($rental->invoices()->sole()->items()->sole()->description)->toContain('Room 102, apartment Z-1 and shop Z-9 at');

        $this->get(route('rentals.show', $rental))->assertInertia(fn (Assert $page) => $page
            ->where('rental.client.email', $rental->client->email)
            ->where('rental.apartments.0.number', 'Z-1')
            ->where('rental.shops.0.number', 'Z-9'));

        $rental->end(today());

        expect($this->apartment->fresh()->status)->toBe('vacant')
            ->and($this->shop->fresh()->status)->toBe('vacant');
    });

    test('rents a shop alone, reserved until the rental starts, and opens the form on it', function () {
        $this->actingAs($this->admin)
            ->get(route('rentals.create', ['shop' => $this->shop->id]))
            ->assertInertia(fn (Assert $page) => $page
                ->where('defaults.property_id', $this->shop->property_id)
                ->where('defaults.shop_ids', [$this->shop->id])
                ->where('defaults.room_ids', []));

        $this->post(route('rentals.store'), ($this->unitsInput)(['room_ids' => [], 'apartment_ids' => [], 'start_date' => '2026-11-01']))->assertSessionHasNoErrors();

        expect($this->shop->fresh()->status)->toBe('reserved');

        $this->travelTo('2026-11-01 09:00');
        $this->artisan('leasing:refresh');

        expect($this->shop->fresh()->status)->toBe('occupied');
    });

    test('refuses units already taken or out of service, and a rental of nothing', function () {
        $rental = rentedRooms([$this->apartment, $this->shop], ['start_date' => '2026-10-01']);
        $broken = Shop::factory()->create(['property_id' => $this->shop->property_id, 'shop_number' => 'Z-10', 'status' => 'under_maintenance']);

        $this->actingAs($this->admin)
            ->post(route('rentals.store'), ($this->unitsInput)(['shop_ids' => [$broken->id]]))
            ->assertSessionHasErrors(['apartment_ids' => 'Apartment Z-1 is no longer free. Choose another.', 'shop_ids' => 'Shop Z-10 is no longer free. Choose another.']);

        $this->post(route('rentals.store'), ($this->unitsInput)(['room_ids' => [], 'apartment_ids' => [], 'shop_ids' => []]))
            ->assertSessionHasErrors(['room_ids' => 'Choose at least one room, apartment or shop.']);

        $this->post(route('contracts.store'), [
            'client_id' => $rental->client_id, 'start_date' => '2026-11-01', 'end_date' => '2027-10-31', 'payments_per_year' => 12, 'payment_terms_days' => 7, 'monthly_rent' => 3000, 'people_count' => 1,
            'lines' => [['unit_type' => 'shop', 'property_id' => $this->shop->property_id, 'shop_id' => $this->shop->id]],
        ])->assertSessionHasErrors(['lines.0.shop_id' => "Rented short-term under {$rental->rental_number}."]);

        expect(RoomRental::count())->toBe(1);
    });

    test('keeps a unit let short-term occupied when an older contract on it is refreshed', function () {
        $contract = Contract::factory()->create(['client_id' => Client::factory()->create(['company_id' => $this->company->id])->id, 'start_date' => '2025-10-01', 'end_date' => '2026-09-30', 'status' => 'ended']);
        ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $this->shop->property_id, 'unit_type' => 'shop', 'room_id' => null, 'shop_id' => $this->shop->id, 'start_date' => '2025-10-01', 'end_date' => '2026-09-30']);
        rentedRooms($this->shop, ['start_date' => '2026-10-01'])->recountUnits();

        $contract->syncUnitStatuses();

        expect($this->shop->fresh()->status)->toBe('occupied');
    });

    test('shows the renter on the property’s allocation page and the occupancy report', function () {
        $rental = rentedRooms([$this->apartment, $this->shop], ['start_date' => '2026-10-01', 'monthly_rent' => 5000]);
        $rental->recountUnits();
        $shopRow = fn ($rows) => collect($rows)->firstWhere('number', 'Z-9');

        $this->actingAs($this->admin)
            ->get(route('properties.allocation', $rental->property_id))
            ->assertInertia(fn (Assert $page) => $page->where('shops', fn ($rows) => $shopRow($rows)['allocation'] === 'short_term' && (float) $shopRow($rows)['monthly'] === 3750.0));

        $this->get(route('reports.occupancy'))->assertOk();
    });
});

describe('rent', function () {
    test('works out what is owed, paid to date and overdue once the grace days pass', function () {
        $rental = rentedRooms($this->dormRoom, ['start_date' => '2026-08-01', 'monthly_rent' => 1000], paid: 1000);

        $this->actingAs($this->admin)
            ->get(route('rentals.show', $rental))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Rentals/Show')
                ->where('rental.standing.due', 3000)
                ->where('rental.standing.paid', 1000)
                ->where('rental.standing.arrears', 2000)
                ->where('rental.standing.paidThrough', '2026-08-31')
                ->where('rental.standing.nextDue', '2026-09-01')
                ->where('rental.standing.standing', 'overdue')
                ->has('statement', 4)
                ->where('statement.0.status', 'paid')
                ->where('statement.2.status', 'unpaid')
                ->where('statement.3.status', 'upcoming')
                ->where('statement.3.end', '2026-11-30')
            );

        expect($rental->rentStanding(CarbonImmutable::parse('2026-09-06'))['standing'])->toBe('due')
            ->and($rental->rentStanding(CarbonImmutable::parse('2026-09-07'))['standing'])->toBe('overdue');
    });

    test('charges a month cut short by moving out for its days', function () {
        $rental = rentedRooms($this->dormRoom, ['start_date' => '2026-10-01', 'monthly_rent' => 3000]);

        $rental->end(CarbonImmutable::parse('2026-11-16'));

        expect($rental->rentDue(CarbonImmutable::parse('2026-11-20')))->toBe(4500.0);
    });

    test('goes on charging month after month until it is ended, whatever end date an older rental was saved with', function () {
        $rental = rentedRooms($this->dormRoom, ['start_date' => '2026-07-01', 'end_date' => '2026-08-31', 'monthly_rent' => 1000]);

        expect($rental->rentDue())->toBe(4000.0)
            ->and($rental->rentDue(CarbonImmutable::parse('2027-07-01')))->toBe(13000.0)
            ->and($rental->collectionLimit())->toBeNull();

        $rental->end(CarbonImmutable::parse('2026-11-01'));

        expect($rental->rentDue(CarbonImmutable::parse('2027-07-01')))->toBe(4000.0)
            ->and($rental->collectionLimit())->toBe(4000.0);
    });

    test('shows a month paid ahead as coming from credit on the rental’s statement', function () {
        $rental = rentedRooms($this->dormRoom, ['start_date' => '2026-10-01', 'monthly_rent' => 1000], paid: 2000);

        $this->actingAs($this->admin)
            ->get(route('rentals.show', $rental))
            ->assertInertia(fn (Assert $page) => $page
                ->has('statement', 3)
                ->where('statement.0.status', 'paid')
                ->where('statement.1.status', 'credit')
                ->where('statement.2.status', 'upcoming')
                ->where('rental.standing.paidThrough', '2026-11-30')
            );
    });

    test('records a cash payment as a receipt for the months it pays', function () {
        $rental = rentedRooms($this->dormRoom, ['start_date' => '2026-10-01', 'monthly_rent' => 1000]);

        $this->actingAs($this->admin)
            ->post(route('rentals.payments.store', $rental), ['purpose' => 'rent', 'method' => 'cash', 'amount' => 2000, 'paid_on' => '2026-10-17'])
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success', "Receipt RR-2026-0001 was recorded for {$rental->client->name}.");

        $receipt = RentalPayment::sole();

        expect($receipt->status)->toBe('cleared')
            ->and($receipt->period_start->toDateString())->toBe('2026-10-01')
            ->and($receipt->period_end->toDateString())->toBe('2026-11-30')
            ->and($rental->rentStanding()['paidThrough']->toDateString())->toBe('2026-11-30');
    });

    test('takes a cheque in submitted, makes it a receipt when it clears and voids it when it bounces', function () {
        $rental = rentedRooms($this->dormRoom, ['start_date' => '2026-10-01', 'monthly_rent' => 1000]);

        $this->actingAs($this->admin)
            ->post(route('rentals.payments.store', $rental), ['purpose' => 'rent', 'method' => 'cheque', 'amount' => 1000, 'cheque_number' => '445566', 'bank_name' => 'Mashreq', 'cheque_date' => '2026-10-15'])
            ->assertSessionHasNoErrors();

        $cheque = Cheque::sole();
        expect($cheque->direction)->toBe('received')
            ->and($cheque->status)->toBe('deposited')
            ->and($cheque->chequeable->is($rental))->toBeTrue()
            ->and(RentalPayment::count())->toBe(0);

        $this->actingAs($this->admin)->post(route('cheques.status', $cheque), ['cheque_status_id' => ChequeStatus::where('slug', 'approved')->value('id'), 'date' => '2026-10-17'])->assertSessionHasNoErrors();

        $receipt = RentalPayment::sole();
        expect($receipt->cheque_id)->toBe($cheque->id)
            ->and($receipt->method)->toBe('cheque')
            ->and($rental->rentStanding()['arrears'])->toBe(0.0);

        $this->actingAs($this->admin)->post(route('cheques.status', $cheque), ['cheque_status_id' => ChequeStatus::where('slug', 'bounced')->value('id'), 'date' => '2026-10-17', 'reason' => 'Insufficient funds']);

        expect($receipt->fresh()->status)->toBe('void')
            ->and($rental->rentStanding()['arrears'])->toBe(1000.0);
    });

    test('lists a tenant’s cheque in the register under their rental', function () {
        $rental = rentedRooms($this->dormRoom);
        $rental->receiveCheque(['purpose' => 'rent', 'cheque_date' => '2026-11-01', 'amount' => 900, 'cheque_number' => '318842', 'bank_name' => 'Emirates NBD']);

        $this->actingAs($this->admin)
            ->get(route('cheques.index', ['party' => ["client:{$rental->client_id}"]]))
            ->assertInertia(fn (Assert $page) => $page
                ->where('cheques.total', 1)
                ->where('cheques.data.0.agreement', ['type' => 'room_rental', 'id' => $rental->id, 'number' => $rental->rental_number])
                ->where('cheques.data.0.party.name', $rental->client->name)
            );
    });

    test('voids a receipt made by mistake but leaves one from a cheque to the cheque', function () {
        $rental = rentedRooms($this->dormRoom, paid: 900);
        $receipt = RentalPayment::sole();

        $this->actingAs($this->admin)->post(route('rental-payments.void', $receipt), ['reason' => 'Recorded twice'])->assertSessionHasNoErrors();

        expect($receipt->fresh()->status)->toBe('void')
            ->and($receipt->fresh()->void_reason)->toBe('Recorded twice')
            ->and($rental->rentStanding()['paid'])->toBe(0.0);

        $fromCheque = $rental->recordPayment(['paid_on' => '2026-10-17', 'amount' => 900, 'purpose' => 'rent', 'method' => 'cheque'], cheque: $rental->receiveCheque(['purpose' => 'rent', 'cheque_date' => '2026-10-17', 'amount' => 900, 'cheque_number' => '1', 'bank_name' => 'Mashreq']));

        $this->actingAs($this->admin)
            ->post(route('rental-payments.void', $fromCheque), ['reason' => 'Mistake'])
            ->assertSessionHasErrors(['reason' => 'This receipt came from a cheque. Mark the cheque as bounced in the cheque register instead.']);
    });
});

describe('a running rental', function () {
    test('moves the tenant out, handing back the deposit and freeing the room', function () {
        $rental = rentedRooms($this->dormRoom, ['start_date' => '2026-09-01', 'monthly_rent' => 900], paid: 1800, depositPaid: 900);

        $this->actingAs($this->admin)
            ->post(route('rentals.end', $rental), ['moved_out_on' => '2026-10-17', 'deposit_refunded' => 600, 'deposit_refund_method' => 'cash', 'deposit_refund_front' => UploadedFile::fake()->image('signed.jpg')])
            ->assertSessionHasNoErrors();

        $rental->refresh();

        expect($rental->status)->toBe('ended')
            ->and($rental->moved_out_on->toDateString())->toBe('2026-10-17')
            ->and((float) $rental->deposit()->sole()->settlements()->sole()->amount)->toBe(600.0)
            ->and($rental->depositStanding()['held'])->toBe(300.0)
            ->and(RoomRental::heldUnitIds('rooms', $this->company->id))->toBe([])
            ->and($this->dormRoom->refresh()->is_occupied)->toBeFalse();
    });

    test('hands back no more deposit than is held', function () {
        $rental = rentedRooms($this->dormRoom, ['security_deposit' => 500], depositPaid: 500);

        $this->actingAs($this->admin)
            ->post(route('rentals.end', $rental), ['moved_out_on' => '2026-10-20', 'deposit_refunded' => 900, 'deposit_refund_method' => 'cash', 'deposit_refund_front' => UploadedFile::fake()->image('signed.jpg')])
            ->assertSessionHasErrors(['deposit_refunded' => 'Only 500 of the deposit is held, so no more can be handed back.']);

        expect($rental->fresh()->status)->toBe('active');
    });

    test('cannot be set for fewer people than the occupants already on it', function () {
        $rental = rentedRooms($this->dormRoom, ['start_date' => '2026-10-01', 'monthly_rent' => 900, 'people_count' => 2]);
        Occupant::factory()->on($rental)->count(2)->create();
        $terms = ['monthly_rent' => 900, 'security_deposit' => (float) $rental->security_deposit, 'start_date' => '2026-10-01'];

        $this->actingAs($this->admin)
            ->put(route('rentals.update', $rental), [...$terms, 'people_count' => 1])
            ->assertSessionHasErrors(['people_count' => '2 people are already on this rental, so it must be for at least 2.']);

        $this->actingAs($this->admin)->put(route('rentals.update', $rental), [...$terms, 'people_count' => 3])->assertSessionHasNoErrors();

        expect($rental->fresh()->people_count)->toBe(3);
    });

    test('keeps the rent and start date once rent is paid, but lets the deposit change', function () {
        $rental = rentedRooms($this->dormRoom, ['start_date' => '2026-10-01', 'monthly_rent' => 900], paid: 900);
        $terms = ['monthly_rent' => 900, 'security_deposit' => 900, 'start_date' => '2026-10-01', 'people_count' => 2];

        $this->actingAs($this->admin)
            ->put(route('rentals.update', $rental), [...$terms, 'monthly_rent' => 1100])
            ->assertSessionHasErrors('monthly_rent');

        $this->actingAs($this->admin)
            ->put(route('rentals.update', $rental), [...$terms, 'security_deposit' => 1200])
            ->assertSessionHasNoErrors();

        expect((float) $rental->fresh()->security_deposit)->toBe(1200.0)
            ->and((float) $rental->fresh()->monthly_rent)->toBe(900.0)
            ->and($rental->fresh()->lastDay())->toBeNull();
    });

    test('holds its rooms however long it runs, until it is ended', function () {
        $rental = rentedRooms($this->dormRoom, ['start_date' => '2025-01-01', 'end_date' => '2025-03-31']);
        $sameRoom = rentalInput(['property_id' => $this->dormRoom->property_id, 'room_ids' => [$this->dormRoom->id]]);

        $this->actingAs($this->admin)
            ->post(route('rentals.store'), $sameRoom)
            ->assertSessionHasErrors(['room_ids' => 'Room 103 is no longer free. Choose another.']);

        expect($this->dormRoom->refresh()->isHeld())->toBeTrue();

        $rental->end(today());

        $this->actingAs($this->admin)->post(route('rentals.store'), $sameRoom)->assertSessionHasNoErrors();
    });

    test('lists rentals and narrows them to those overdue', function () {
        $paidUp = rentedRooms([$this->privateRoom, $this->twinRoom], ['start_date' => '2026-10-01', 'monthly_rent' => 1500], paid: 1500);
        $overdue = rentedRooms($this->dormRoom, ['start_date' => '2026-09-01', 'monthly_rent' => 900], paid: 900);

        $this->actingAs($this->admin)
            ->get(route('rentals.index', ['standing' => ['overdue']]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Rentals/Index')
                ->where('rentals.total', 1)
                ->where('rentals.data.0.number', $overdue->rental_number)
                ->where('rentals.data.0.rooms.0.number', '103')
                ->where('summary.active', 2)
                ->where('summary.units', 3)
                ->where('summary.arrears', ['count' => 1, 'amount' => 900, 'overdue' => 1])
                ->where('facets.standing', [['value' => 'paid_up', 'count' => 1], ['value' => 'due', 'count' => 0], ['value' => 'overdue', 'count' => 1]])
            );

        expect($paidUp->rentStanding()['standing'])->toBe('paid_up');
    });

    test('narrows the list to rentals of companies or of individuals', function () {
        rentedRooms($this->privateRoom, ['start_date' => '2026-10-01']);
        $byPerson = rentedRooms($this->dormRoom, ['start_date' => '2026-10-01', 'client_id' => Client::factory()->individual()->create(['company_id' => $this->company->id])->id]);

        $this->actingAs($this->admin)
            ->get(route('rentals.index', ['types' => ['individual']]))
            ->assertInertia(fn (Assert $page) => $page
                ->where('rentals.total', 1)
                ->where('rentals.data.0.number', $byPerson->rental_number)
                ->where('rentals.data.0.tenant.type', 'individual')
                ->where('facets.types', [['value' => 'company', 'count' => 1], ['value' => 'individual', 'count' => 1]])
            );
    });

    test('shows a company’s rentals on their client page', function () {
        $rental = rentedRooms($this->dormRoom, ['start_date' => '2026-09-01', 'monthly_rent' => 900], paid: 900);

        $this->actingAs($this->admin)
            ->get(route('clients.show', $rental->client_id))
            ->assertInertia(fn (Assert $page) => $page
                ->has('rentals', 1)
                ->where('rentals.0.number', $rental->rental_number)
                ->where('rentals.0.standing.arrears', 900)
            );
    });

    test('hides another company’s rentals and receipts', function () {
        $rental = rentedRooms(Room::factory()->create(), paid: 900);
        $receipt = RentalPayment::sole();
        $receipt->keepProof(UploadedFile::fake()->image('receipt.jpg'));

        $this->actingAs($this->admin)->get(route('rentals.show', $rental))->assertNotFound();
        $this->actingAs($this->admin)->get(route('rental-payments.show', $receipt))->assertNotFound();
        $this->actingAs($this->admin)->get($receipt->proofImageUrl())->assertNotFound();
        $this->actingAs($this->admin)->post(route('rentals.payments.store', $rental), ['purpose' => 'rent', 'method' => 'cash', 'amount' => 10, 'paid_on' => '2026-10-17'])->assertNotFound();

        expect(RentalPayment::count())->toBe(1);
    });
});
