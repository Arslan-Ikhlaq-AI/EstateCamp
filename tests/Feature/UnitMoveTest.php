<?php

use App\Models\Client;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\Property;
use App\Models\Room;
use App\Models\RoomRental;
use App\Models\Shop;
use App\Models\User;
use App\Models\UserRole;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(10, 0));

    $this->property = Property::factory()->create();
    $this->user = User::factory()->create(['company_id' => $this->property->company_id]);
    $this->room = fn (string $number, array $attributes = []) => Room::factory()->create(['property_id' => $this->property->id, 'room_number' => $number, 'monthly_rent' => 2000, ...$attributes]);
    $this->contractOn = function (string $clientName, Room|Shop $unit, float $rate = 3000): Contract {
        $contract = Contract::factory()->active()->create([
            'client_id' => Client::factory()->create(['company_id' => $this->property->company_id, 'name' => $clientName])->id,
        ]);
        ContractLine::factory()->create([
            'contract_id' => $contract->id,
            'property_id' => $this->property->id,
            'unit_type' => $unit instanceof Room ? 'room' : 'shop',
            'room_id' => $unit instanceof Room ? $unit->id : null,
            'shop_id' => $unit instanceof Shop ? $unit->id : null,
            'monthly_rate' => $rate,
        ]);
        $contract->syncUnitStatuses();

        return $contract;
    };
    $this->rentalOn = fn (Room|Shop ...$rooms) => tap(RoomRental::factory()->forRooms(...$rooms)->create([
        'client_id' => Client::factory()->create(['company_id' => $this->property->company_id, 'name' => 'Gulf Crew Services'])->id,
        'start_date' => '2026-09-01',
        'monthly_rent' => 2400,
    ]))->recountUnits();
    $this->move = fn (Room|Shop $unit, Contract|RoomRental $holder, string $target, string $mode = 'move', ?User $user = null) => $this->actingAs($user ?? $this->user)
        ->from(route('properties.allocation', $this->property))
        ->post(route('properties.allocation.move', $this->property), [
            'kind' => $unit instanceof Room ? 'rooms' : 'shops',
            'unit_id' => $unit->id,
            'holder' => $holder instanceof Contract ? 'contract' : 'rental',
            'holder_id' => $holder->id,
            'target' => $target,
            'mode' => $mode,
        ]);
});

test('moves a contract from its room to an empty one, keeping the rent', function () {
    $from = ($this->room)('104');
    $to = ($this->room)('205');
    $contract = ($this->contractOn)('Al Hajar Contracting', $from);

    ($this->move)($from, $contract, '205')
        ->assertRedirect(route('properties.allocation', $this->property))
        ->assertSessionHasNoErrors()
        ->assertSessionHas('success');

    $line = $contract->lines()->sole();
    expect($line->room_id)->toBe($to->id)
        ->and((float) $line->monthly_rate)->toBe(3000.0)
        ->and($from->fresh()->is_occupied)->toBeFalse()
        ->and($to->fresh()->is_occupied)->toBeTrue();
});

test('refuses to move into a room that is still occupied, or that is missing or out of service', function () {
    $from = ($this->room)('104');
    $taken = ($this->room)('204');
    ($this->room)('300', ['status' => 'under_maintenance']);
    $contract = ($this->contractOn)('Al Hajar Contracting', $from);
    ($this->contractOn)('Titan Construction', $taken);

    ($this->move)($from, $contract, '204')->assertSessionHasErrors(['target' => 'Room 204 is still occupied by Titan Construction ('.Contract::query()->latest('id')->value('contract_number').'). It is not empty. Use Swap to switch them.']);
    ($this->move)($from, $contract, '999')->assertSessionHasErrors(['target' => 'There is no room 999 in this property.']);
    ($this->move)($from, $contract, '300')->assertSessionHasErrors('target');
    ($this->move)($from, $contract, '104')->assertSessionHasErrors('target');

    expect($contract->lines()->sole()->room_id)->toBe($from->id);
});

test('refuses a room a short-term rental holds', function () {
    $from = ($this->room)('104');
    $rented = ($this->room)('105');
    $contract = ($this->contractOn)('Al Hajar Contracting', $from);
    ($this->rentalOn)($rented);

    ($this->move)($from, $contract, '105')->assertSessionHasErrors('target');

    expect($contract->lines()->sole()->room_id)->toBe($from->id);
});

test('swaps the rooms of two contracts', function () {
    $first = ($this->room)('104');
    $second = ($this->room)('204');
    $alHajar = ($this->contractOn)('Al Hajar Contracting', $first, 3000);
    $titan = ($this->contractOn)('Titan Construction', $second, 2500);

    ($this->move)($first, $alHajar, '204', 'swap')->assertSessionHasNoErrors();

    expect($alHajar->lines()->sole()->room_id)->toBe($second->id)
        ->and($titan->lines()->sole()->room_id)->toBe($first->id)
        ->and($first->fresh())->is_occupied->toBeTrue()->monthly_rent->toEqual(2500)
        ->and($second->fresh())->is_occupied->toBeTrue()->monthly_rent->toEqual(3000);
});

test('swaps a contract with a short-term rental', function () {
    $contractRoom = ($this->room)('104');
    $rentalRoom = ($this->room)('105');
    $otherRentalRoom = ($this->room)('106');
    $contract = ($this->contractOn)('Al Hajar Contracting', $contractRoom);
    $rental = ($this->rentalOn)($rentalRoom, $otherRentalRoom);

    ($this->move)($rentalRoom, $rental, '104', 'swap')->assertRedirect()->assertSessionHasNoErrors();

    expect($rental->rooms()->pluck('rooms.id')->sort()->values()->all())->toBe(collect([$contractRoom->id, $otherRentalRoom->id])->sort()->values()->all())
        ->and($contract->lines()->sole()->room_id)->toBe($rentalRoom->id)
        ->and((float) $rental->fresh()->monthly_rent)->toBe(2400.0);
});

test('a swap onto an empty room is a plain move, and rooms of the same contract are not swapped', function () {
    $first = ($this->room)('104');
    ($this->room)('105');
    $contract = ($this->contractOn)('Al Hajar Contracting', $first);

    ($this->move)($first, $contract, '105', 'swap')->assertSessionHasNoErrors();
    expect($contract->lines()->sole()->room->room_number)->toBe('105');

    $rental = ($this->rentalOn)(($this->room)('201'), ($this->room)('202'));
    ($this->move)(Room::query()->where('room_number', '201')->sole(), $rental, '202', 'swap')
        ->assertSessionHasErrors(['target' => 'Room 202 is under the same rental, so there is nothing to swap.']);
});

test('moves a shop and frees the one it left', function () {
    $from = Shop::factory()->create(['property_id' => $this->property->id, 'shop_number' => 'S-1', 'status' => 'vacant']);
    $to = Shop::factory()->create(['property_id' => $this->property->id, 'shop_number' => 'S-2', 'status' => 'vacant']);
    $contract = ($this->contractOn)('Sajid Khan', $from, 4000);
    expect($from->fresh()->status)->toBe('occupied');

    ($this->move)($from, $contract, 's-2')->assertSessionHasNoErrors();

    expect($contract->lines()->sole()->shop_id)->toBe($to->id)
        ->and($from->fresh()->status)->toBe('vacant')
        ->and($to->fresh()->status)->toBe('occupied');
});

test('only someone who may edit contracts moves a contract', function () {
    $from = ($this->room)('104');
    ($this->room)('105');
    $contract = ($this->contractOn)('Al Hajar Contracting', $from);
    $viewer = User::factory()->create([
        'company_id' => $this->property->company_id,
        'user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id,
        'permissions' => ['properties.view', 'contracts.view', 'rentals.edit'],
    ]);

    ($this->move)($from, $contract, '105', user: $viewer)->assertForbidden();

    expect($contract->lines()->sole()->room_id)->toBe($from->id);
});

test('another company’s property is not found', function () {
    $from = ($this->room)('104');
    $contract = ($this->contractOn)('Al Hajar Contracting', $from);
    $stranger = User::factory()->create();

    ($this->move)($from, $contract, '105', user: $stranger)->assertNotFound();
});

test('moves a short-term renter to an empty shop, and swaps shops with a contract', function () {
    [$from, $empty, $contractShop] = array_map(fn (string $number) => Shop::factory()->create(['property_id' => $this->property->id, 'shop_number' => $number, 'status' => 'vacant']), ['S-1', 'S-2', 'S-3']);
    $rental = ($this->rentalOn)($from);
    $contract = ($this->contractOn)('Al Hajar Contracting', $contractShop);

    ($this->move)($from, $rental, 'S-2')->assertSessionHasNoErrors();

    expect($from->fresh()->status)->toBe('vacant')
        ->and($empty->fresh()->status)->toBe('occupied');

    ($this->move)($empty, $rental, 'S-3', 'swap')->assertSessionHasNoErrors();

    expect($rental->shops()->sole()->id)->toBe($contractShop->id)
        ->and($contract->lines()->sole()->shop_id)->toBe($empty->id)
        ->and($empty->fresh()->status)->toBe('occupied')
        ->and($contractShop->fresh()->status)->toBe('occupied');
});
