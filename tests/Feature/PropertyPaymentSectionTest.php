<?php

use App\Models\Cheque;
use App\Models\Client;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\HeadLease;
use App\Models\MaintenanceJob;
use App\Models\Property;
use App\Models\Room;
use App\Models\User;
use App\Models\UserRole;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(10, 0));

    $this->harbour = Property::factory()->create(['name' => 'Harbour Camp']);
    $this->desert = Property::factory()->create(['name' => 'Desert Camp', 'company_id' => $this->harbour->company_id]);
    $this->quiet = Property::factory()->create(['name' => 'Quiet Camp', 'company_id' => $this->harbour->company_id]);
    $this->user = User::factory()->create(['company_id' => $this->harbour->company_id]);

    $this->contractChequeAt = function (Property $property, float $amount) {
        $client = Client::factory()->create(['company_id' => $property->company_id]);
        $contract = Contract::factory()->active()->create(['client_id' => $client->id, 'start_date' => '2026-08-01', 'end_date' => '2027-07-31']);
        $room = Room::factory()->create(['property_id' => $property->id, 'monthly_rent' => $amount]);
        ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $property->id, 'unit_type' => 'room', 'room_id' => $room->id, 'monthly_rate' => $amount]);

        return Cheque::factory()->forAgreement($contract)->create(['sequence' => 1, 'cheque_date' => '2026-10-05', 'amount' => $amount]);
    };
});

test('shows one section for every property as a card, the same as the property payments page, with the totals and the quiet properties named', function () {
    $harbourCheque = ($this->contractChequeAt)($this->harbour, 2000);
    $desertCheque = ($this->contractChequeAt)($this->desert, 3500);

    $this->actingAs($this->user)->get(route('property-payments.contract-cheques'))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('PropertyPayments/Section')
        ->where('section', 'contract-cheques')
        ->where('side', 'in')
        ->has('cards', 2)
        ->where('cards.0.property.name', 'Desert Camp')
        ->where('cards.0.lists.contractCheques.0.id', $desertCheque->id)
        ->where('cards.1.lists.contractCheques.0.id', $harbourCheque->id)
        ->where('cards.1.summary.expected', ['count' => 1, 'amount' => 2000])
        ->where('totals.expected', ['count' => 2, 'amount' => 5500])
        ->where('quiet.0.name', 'Quiet Camp')
        ->has('properties', 3)
    );

    // The property's own payments page reads the section the same way.
    $propertyPage = $this->actingAs($this->user)->get(route('properties.payments', $this->harbour))->inertiaProps();
    $sectionPage = $this->actingAs($this->user)->get(route('property-payments.contract-cheques', ['property' => $this->harbour->id]))->inertiaProps();

    expect($sectionPage['cards'])->toHaveCount(1)
        ->and($sectionPage['cards'][0]['lists']['contractCheques'])->toEqual($propertyPage['incoming']['contractCheques'])
        ->and($sectionPage['cards'][0]['summary'])->toEqual($propertyPage['summary']['cheques'])
        ->and($sectionPage['quiet'])->toBe([]);
});

test('a camp boss sees only their camps, and a payments out page needs its section view permission', function () {
    MaintenanceJob::factory()->completed()->create(['property_id' => $this->harbour->id, 'reported_on' => '2026-10-10', 'completed_on' => '2026-10-10', 'amount' => 450, 'payment_method' => null]);
    MaintenanceJob::factory()->completed()->create(['property_id' => $this->desert->id, 'reported_on' => '2026-10-10', 'completed_on' => '2026-10-10', 'amount' => 300, 'payment_method' => null]);

    $boss = User::factory()->create(['company_id' => $this->harbour->company_id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id]);
    $boss->properties()->sync([$this->harbour->id]);
    $boss->forceFill(['permissions' => ['property_payments.view', 'out_cash.view']])->save();

    $this->actingAs($boss)->get(route('property-payments.bills-and-cash'))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('side', 'out')
        ->has('properties', 1)
        ->has('cards', 1)
        ->where('cards.0.property.id', $this->harbour->id)
        ->where('cards.0.summary.toPay', ['count' => 1, 'amount' => 450])
        ->where('can.editOut', false)
    );

    $this->actingAs($boss)->get(route('property-payments.expenses'))->assertForbidden();
});

test('the overall payments page shows a box for every property with the totals added up', function () {
    ($this->contractChequeAt)($this->harbour, 2000);

    $this->actingAs($this->user)->get(route('property-payments.overall'))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('PropertyPayments/Overall')
        ->has('cards', 3)
        ->where('cards.0.property.name', 'Desert Camp')
        ->where('cards.1.figures.in.contractCheques.expected', ['count' => 1, 'amount' => 2000])
        ->where('cards.1.figures.in.contractCheques.waiting', ['count' => 1, 'amount' => 2000])
        ->where('totals.in.estimated', 2000)
        ->where('totals.in.received', 0)
        ->where('totals.in.toReceive', 2000)
        ->has('totals.out.paid')
        ->missing('totals.profit')
    );
});

test('the cheques register narrows to the properties chosen', function () {
    $harbourCheque = ($this->contractChequeAt)($this->harbour, 2000);
    ($this->contractChequeAt)($this->desert, 3500);

    $this->actingAs($this->user)->get(route('cheques.index', ['period' => 'all', 'property' => [(string) $this->harbour->id]]))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->has('cheques.data', 1)
        ->where('cheques.data.0.id', $harbourCheque->id)
        ->where('facets.property', [
            ['value' => (string) $this->desert->id, 'label' => 'Desert Camp', 'count' => 1],
            ['value' => (string) $this->harbour->id, 'label' => 'Harbour Camp', 'count' => 1],
        ])
    );
});

test('the cheques register follows the payments page: contract cheques locked without their permission, landlord cheques for super admins only', function () {
    $contractCheque = ($this->contractChequeAt)($this->harbour, 2000);
    Cheque::factory()->forAgreement(HeadLease::factory()->create(['property_id' => $this->harbour->id]))->create(['cheque_date' => '2026-10-01']);

    $manager = User::factory()->create(['company_id' => $this->harbour->company_id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id]);
    $manager->properties()->sync([$this->harbour->id]);
    $manager->forceFill(['permissions' => ['cheques.view', 'cheques.status']])->save();

    $this->actingAs($manager)->get(route('cheques.index', ['period' => 'all']))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->has('cheques.data', 1)
        ->where('cheques.data.0.id', $contractCheque->id)
        ->where('cheques.data.0.locked', true)
    );

    $superAdmin = User::factory()->create(['company_id' => $this->harbour->company_id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);

    $this->actingAs($superAdmin)->get(route('cheques.index', ['period' => 'all']))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->has('cheques.data', 2)
        ->where('cheques.data.0.locked', false)
    );
});
