<?php

use App\Models\Client;
use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\Occupant;
use App\Models\Property;
use App\Models\RoomRental;
use App\Models\User;
use App\Models\UserRole;
use Database\Seeders\PortfolioSeeder;
use Database\Seeders\PropertySeeder;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(10, 0));
    $this->seed(PortfolioSeeder::class);

    $this->admin = User::where('email', 'omar.rahman@horizonfm.test')->sole();
    $this->company = Company::findOrFail($this->admin->company_id);
    $this->alQuoz = $this->company->properties()->where('code', PropertySeeder::AL_QUOZ)->sole();
    $this->jebelAli = $this->company->properties()->where('code', PropertySeeder::JEBEL_ALI)->sole();
});

/**
 * A company's running contract for `$people` people, taking one room at `$property`.
 *
 * @param  array<string, mixed>  $attributes
 */
function occupantContract(Property $property, int $people, array $attributes = []): Contract
{
    $contract = Contract::factory()->active()->create([
        'client_id' => Client::factory()->create(['company_id' => $property->company_id])->id,
        'end_date' => '2027-06-30',
        'people_count' => $people,
        ...$attributes,
    ]);
    ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $property->id, 'room_id' => $property->rooms()->firstOrFail()->id]);

    return $contract;
}

test('adds several people to a contract at once, then goes back to it when asked', function () {
    $contract = occupantContract($this->alQuoz, 3);

    $this->actingAs($this->admin)
        ->post(route('occupants.store'), [
            'agreement' => "contract:{$contract->id}",
            'people' => [
                ['full_name' => 'Mohammed Rafiq', 'id_type' => 'passport', 'id_number' => 'BD4410271', 'nationality' => 'Bangladeshi', 'employee_number' => 'GB-1001'],
                ['full_name' => 'Suresh Kumar', 'id_type' => 'passport', 'id_number' => '', 'phone' => ''],
            ],
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect(route('occupants.index', ['agreements' => ["contract:{$contract->id}"]]))
        ->assertSessionHas('success', "2 people were added to {$contract->contract_number} (2 of 3 people).");

    expect($contract->occupants()->orderBy('full_name')->get(['full_name', 'id_type', 'id_number', 'phone', 'company_id'])->toArray())->toBe([
        ['full_name' => 'Mohammed Rafiq', 'id_type' => 'passport', 'id_number' => 'BD4410271', 'phone' => null, 'company_id' => $this->company->id],
        // An ID type without an ID number is dropped.
        ['full_name' => 'Suresh Kumar', 'id_type' => null, 'id_number' => null, 'phone' => null, 'company_id' => $this->company->id],
    ]);

    $this->actingAs($this->admin)
        ->post(route('occupants.store'), ['agreement' => "contract:{$contract->id}", 'people' => [['full_name' => 'Arjun Thapa']], 'return_to_agreement' => true])
        ->assertRedirect(route('contracts.show', $contract))
        ->assertSessionHas('success', "Arjun Thapa was added to {$contract->contract_number} (3 of 3 people).");
});

test('adds nobody past the number of people a contract is for', function () {
    $contract = occupantContract($this->alQuoz, 2);
    Occupant::factory()->on($contract)->create();

    $this->actingAs($this->admin)
        ->post(route('occupants.store'), ['agreement' => "contract:{$contract->id}", 'people' => [['full_name' => 'One'], ['full_name' => 'Two']]])
        ->assertSessionHasErrors(['people' => "{$contract->contract_number} has room for 1 more person. Remove the extra rows or raise its number of people."]);

    Occupant::factory()->on($contract)->create();

    $this->actingAs($this->admin)
        ->post(route('occupants.store'), ['agreement' => "contract:{$contract->id}", 'people' => [['full_name' => 'One']]])
        ->assertSessionHasErrors(['people' => "{$contract->contract_number} is full: all 2 people are on it. Raise its number of people first."]);

    expect($contract->occupants()->count())->toBe(2);
});

test('adds people only to the company’s running contracts and rentals', function (string $agreement) {
    $this->actingAs($this->admin)
        ->post(route('occupants.store'), ['agreement' => $agreement, 'people' => [['full_name' => 'Arjun Thapa']]])
        ->assertSessionHasErrors(['agreement' => 'Choose a running contract or short-term rental.']);

    expect(Occupant::count())->toBe(0);
})->with([
    'an ended contract' => fn () => 'contract:'.occupantContract(test()->alQuoz, 4, ['start_date' => '2025-01-01', 'end_date' => '2025-12-31'])->id,
    'a draft contract' => fn () => 'contract:'.occupantContract(test()->alQuoz, 4, ['status' => 'draft'])->id,
    'an ended rental' => fn () => 'rental:'.RoomRental::factory()->forRooms(test()->jebelAli->rooms()->firstOrFail())->create(['status' => 'ended'])->id,
    'another company’s contract' => fn () => 'contract:'.Contract::factory()->active()->create(['end_date' => '2027-06-30'])->id,
]);

test('needs a name for each person, and an ID number nobody else has', function () {
    $contract = occupantContract($this->alQuoz, 5);
    Occupant::factory()->create(['company_id' => $this->company->id, 'id_number' => 'N2873301']);

    $this->actingAs($this->admin)
        ->post(route('occupants.store'), [
            'agreement' => "contract:{$contract->id}",
            'people' => [
                ['full_name' => '', 'id_number' => 'BD4410271', 'id_type' => 'passport'],
                ['full_name' => 'Two', 'id_number' => 'bd4410271', 'id_type' => 'passport'],
                ['full_name' => 'Three', 'id_number' => 'N2873301', 'id_type' => 'passport'],
                ['full_name' => 'Four', 'id_number' => 'X1'],
            ],
        ])
        ->assertSessionHasErrors([
            'people.0.full_name',
            'people.1.id_number' => 'This ID number is entered twice.',
            'people.2.id_number' => 'Another occupant already has this ID number.',
            'people.3.id_type',
        ]);

    expect($contract->occupants()->count())->toBe(0);
});

test('moves a person to another contract or rental with room, and takes them off', function () {
    $contract = occupantContract($this->alQuoz, 1);
    $rental = RoomRental::factory()->forRooms($this->jebelAli->rooms()->firstOrFail())->create(['people_count' => 2, 'company_id' => $this->company->id]);
    $person = Occupant::factory()->on($rental)->create(['full_name' => 'Grace Mendoza']);
    Occupant::factory()->on($contract)->create();

    $this->actingAs($this->admin)
        ->put(route('occupants.place', $person), ['agreement' => "contract:{$contract->id}"])
        ->assertSessionHasErrors(['agreement' => "{$contract->contract_number} is full: 1 of 1 people are on it. Raise its number of people first, or choose another."]);

    $contract->update(['people_count' => 2]);

    $this->actingAs($this->admin)
        ->put(route('occupants.place', $person), ['agreement' => "contract:{$contract->id}"])
        ->assertSessionHasNoErrors()
        ->assertSessionHas('success', "Grace Mendoza now lives under {$contract->contract_number} (2 of 2 people).");

    expect($person->refresh()->only(['contract_id', 'room_rental_id']))->toBe(['contract_id' => $contract->id, 'room_rental_id' => null]);

    $this->actingAs($this->admin)
        ->put(route('occupants.place', $person), ['agreement' => ''])
        ->assertSessionHas('success', 'Grace Mendoza was taken off their contract.');

    // Kept on file, under nothing.
    expect($person->refresh()->only(['contract_id', 'room_rental_id']))->toBe(['contract_id' => null, 'room_rental_id' => null]);
});

test('saves a person’s details, keeping them on a contract that has ended since', function () {
    $contract = occupantContract($this->alQuoz, 2);
    $person = Occupant::factory()->on($contract)->create();
    $contract->update(['start_date' => '2025-01-01', 'end_date' => '2025-12-31']);

    $this->actingAs($this->admin)
        ->get(route('occupants.edit', $person))
        ->assertInertia(fn (Assert $page) => $page
            ->component('Occupants/Form')
            ->where('occupant.agreement', "contract:{$contract->id}")
            ->where('occupant.livesUnder.isRunning', false)
            ->where('agreements', fn ($agreements) => collect($agreements)->contains('value', "contract:{$contract->id}"))
        );

    $this->actingAs($this->admin)
        ->put(route('occupants.update', $person), [
            'agreement' => "contract:{$contract->id}",
            'full_name' => 'Kevin Fernandes',
            'id_type' => 'emirates_id',
            'id_number' => '784-1990-1234567-1',
            'nationality' => 'Indian',
            'notes' => 'Moved to the night shift.',
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect(route('occupants.index'));

    expect($person->refresh())
        ->full_name->toBe('Kevin Fernandes')
        ->id_type->toBe('emirates_id')
        ->notes->toBe('Moved to the night shift.')
        ->contract_id->toBe($contract->id);
});

test('lists everyone with where they live, filtered by contract or property, and found by name or contract number', function () {
    $atAlQuoz = occupantContract($this->alQuoz, 4);
    $atJebelAli = occupantContract($this->jebelAli, 3);
    Occupant::factory()->on($atAlQuoz)->create(['full_name' => 'Arjun Thapa']);
    Occupant::factory()->on($atAlQuoz)->create(['full_name' => 'Bikash Gurung']);
    Occupant::factory()->on($atJebelAli)->create(['full_name' => 'Priya Nair']);
    Occupant::factory()->create(['company_id' => $this->company->id, 'full_name' => 'Santosh Rai']);
    Occupant::factory()->create(['full_name' => 'Another Company Worker']);

    $this->actingAs($this->admin)
        ->get(route('occupants.index'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Occupants/Index')
            ->where('occupants.total', 4)
            ->where('occupants.data.0.name', 'Arjun Thapa')
            ->where('occupants.data.0.livesUnder.number', $atAlQuoz->contract_number)
            ->where('occupants.data.0.livesUnder.properties', [$this->alQuoz->name])
            ->where('occupants.data.3.name', 'Santosh Rai')
            ->where('occupants.data.3.livesUnder', null)
            ->where('summary', ['occupants' => 4, 'living' => 3, 'people' => 7, 'unnamed' => 4, 'unplaced' => 1])
            ->where('facets.agreements', fn ($options) => collect($options)->pluck('count', 'value')->all() == [
                "contract:{$atAlQuoz->id}" => 2,
                "contract:{$atJebelAli->id}" => 1,
                'none' => 1,
            ])
        );

    $this->actingAs($this->admin)
        ->get(route('occupants.index', ['agreements' => ["contract:{$atJebelAli->id}", 'none']]))
        ->assertInertia(fn (Assert $page) => $page->where('occupants.data', fn ($people) => collect($people)->pluck('name')->all() === ['Priya Nair', 'Santosh Rai']));

    $this->actingAs($this->admin)
        ->get(route('occupants.index', ['properties' => [(string) $this->alQuoz->id]]))
        ->assertInertia(fn (Assert $page) => $page
            ->where('occupants.data', fn ($people) => collect($people)->pluck('name')->all() === ['Arjun Thapa', 'Bikash Gurung'])
            ->where('facets.properties', fn ($options) => collect($options)->pluck('count', 'value')->all() == [$this->alQuoz->id => 2, $this->jebelAli->id => 1])
        );

    $this->actingAs($this->admin)
        ->get(route('occupants.index', ['search' => $atJebelAli->contract_number]))
        ->assertInertia(fn (Assert $page) => $page->where('occupants.total', 1)->where('occupants.data.0.name', 'Priya Nair'));
});

test('shows the people on a contract’s page and a rental’s page, with a way to add more while there is room', function () {
    $contract = occupantContract($this->alQuoz, 2);
    Occupant::factory()->on($contract)->create(['full_name' => 'Imran Ali']);
    $rental = RoomRental::factory()->forRooms($this->jebelAli->rooms()->firstOrFail())->create();

    $this->actingAs($this->admin)
        ->get(route('contracts.show', $contract))
        ->assertInertia(fn (Assert $page) => $page
            ->where('occupants.0.name', 'Imran Ali')
            ->where('can.addOccupants', true)
            ->where('can.takeOffOccupants', true)
        );

    $this->actingAs($this->admin)
        ->get(route('rentals.show', $rental))
        ->assertInertia(fn (Assert $page) => $page->where('occupants', [])->where('occupantsCan', ['add' => true, 'takeOff' => true]));

    $rental->forceFill(['status' => 'ended'])->save();

    $this->actingAs($this->admin)
        ->get(route('rentals.show', $rental))
        ->assertInertia(fn (Assert $page) => $page->where('occupantsCan.add', false));
});

test('removes a person altogether', function () {
    $person = Occupant::factory()->on(occupantContract($this->alQuoz, 2))->create(['full_name' => 'Tariq Hussain']);

    $this->actingAs($this->admin)
        ->delete(route('occupants.destroy', $person))
        ->assertSessionHas('success', 'Tariq Hussain was removed.');

    $this->assertModelMissing($person);
});

test('shows a camp boss only the people at their camp', function () {
    $boss = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id]);
    $boss->properties()->sync([$this->alQuoz->id]);
    $here = Occupant::factory()->on(occupantContract($this->alQuoz, 2))->create(['full_name' => 'Arjun Thapa']);
    $elsewhere = Occupant::factory()->on(occupantContract($this->jebelAli, 2))->create(['full_name' => 'Priya Nair']);

    $this->actingAs($boss)
        ->get(route('occupants.index'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where('occupants.data', fn ($people) => collect($people)->pluck('id')->all() === [$here->id]));

    $this->actingAs($boss)->get(route('occupants.edit', $here))->assertOk();
    $this->actingAs($boss)->get(route('occupants.edit', $elsewhere))->assertNotFound();
});
