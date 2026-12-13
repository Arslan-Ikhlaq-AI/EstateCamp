<?php

use App\Models\OtherPayment;
use App\Models\Property;
use App\Models\PropertyIncome;
use App\Models\User;
use App\Models\UserRole;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(10, 0));

    $this->property = Property::factory()->create();
    $this->user = User::factory()->create(['company_id' => $this->property->company_id]);
    $this->income = fn (array $attributes = []) => [
        'property_id' => $this->property->id,
        'type' => 'parking',
        'title' => 'Parking for October',
        'received_from' => 'Gulf Crew Services',
        'amount' => 600,
        'received_on' => '2026-10-15',
        'method' => 'bank_transfer',
        'reference' => 'TRF-1020',
        ...$attributes,
    ];
});

test('adds income for a property, listed on its payments and counted as income and revenue', function () {
    Storage::fake('local');

    $this->actingAs($this->user)
        ->get(route('property-incomes.create', ['property' => $this->property->id]))
        ->assertInertia(fn (Assert $page) => $page
            ->component('PropertyIncomes/Form')
            ->where('defaults.property_id', $this->property->id)
            ->where('types', PropertyIncome::TYPES)
        );

    $this->actingAs($this->user)
        ->post(route('property-incomes.store'), ($this->income)(['receipt' => UploadedFile::fake()->create('receipt.pdf', 120, 'application/pdf')]))
        ->assertSessionHasNoErrors()
        ->assertRedirect(route('properties.payments', $this->property));

    $income = PropertyIncome::query()->sole();

    expect($income->income_number)->toBe('PI-2026-0001')
        ->and($income->type)->toBe('parking')
        ->and($income->status)->toBe('received')
        ->and($income->created_by)->toBe($this->user->id)
        ->and($income->receipt_name)->toBe('receipt.pdf');
    Storage::disk('local')->assertExists($income->receipt_path);

    $this->actingAs($this->user)
        ->get(route('properties.payments', $this->property))
        ->assertInertia(fn (Assert $page) => $page
            ->has('incoming.incomes', 1)
            ->where('incoming.incomes.0.number', 'PI-2026-0001')
            ->where('summary.incomes.received', ['count' => 1, 'amount' => 600])
            ->where('summary.income.propertyIncome', 600)
            ->where('summary.income.total', 600)
            ->where('summary.profit', 600)
        );

    $this->actingAs($this->user)
        ->get(route('payments.overview'))
        ->assertInertia(fn (Assert $page) => $page->where('totals.property_income', ['count' => 1, 'amount' => 600]));

    $this->actingAs($this->user)
        ->get(route('analyze', ['period' => '2026-10']))
        ->assertInertia(fn (Assert $page) => $page->where('properties.0.sources.property_income', 600));
});

test('an expense is saved with its type and counts as money out', function () {
    $this->actingAs($this->user)
        ->post(route('other-payments.store'), [
            'property_id' => $this->property->id,
            'status' => 'paid',
            'type' => 'electricity_water',
            'title' => 'DEWA bill for October',
            'paid_to' => 'DEWA',
            'amount' => 900,
            'payment_date' => '2026-10-16',
            'method' => 'bank_transfer',
        ])
        ->assertSessionHasNoErrors();

    expect(OtherPayment::query()->sole()->type)->toBe('electricity_water');

    $this->actingAs($this->user)
        ->get(route('properties.payments', $this->property))
        ->assertInertia(fn (Assert $page) => $page
            ->where('outgoing.expenses.0.type', 'electricity_water')
            ->where('summary.expenses.others', 900)
        );
});

test('income needs a known type, an amount and how it was paid, received by today', function () {
    $this->actingAs($this->user)
        ->post(route('property-incomes.store'), ($this->income)(['type' => 'rent', 'amount' => 0, 'method' => null, 'received_on' => '2026-10-20']))
        ->assertSessionHasErrors(['type', 'amount', 'method', 'received_on']);

    expect(PropertyIncome::query()->count())->toBe(0);
});

test('a cancelled income stops counting, and counts again once restored', function () {
    $income = PropertyIncome::factory()->byTransfer()->create(['property_id' => $this->property->id, 'amount' => 250, 'received_on' => '2026-10-10']);

    $this->actingAs($this->user)
        ->post(route('property-incomes.status', $income), ['status' => 'cancelled'])
        ->assertSessionHasNoErrors();

    $this->actingAs($this->user)
        ->get(route('properties.payments', $this->property))
        ->assertInertia(fn (Assert $page) => $page
            ->where('incoming.incomes.0.status', 'cancelled')
            ->where('summary.income.propertyIncome', 0)
        );

    $this->actingAs($this->user)
        ->post(route('property-incomes.status', $income), ['status' => 'received'])
        ->assertSessionHasNoErrors();

    expect($income->fresh()->status)->toBe('received');
});

test('corrects an income on its form, keeping it at its own property', function () {
    $income = PropertyIncome::factory()->create(['property_id' => $this->property->id]);
    $otherProperty = Property::factory()->create(['company_id' => $this->property->company_id]);

    $this->actingAs($this->user)
        ->get(route('property-incomes.edit', $income))
        ->assertInertia(fn (Assert $page) => $page->where('income.number', $income->income_number));

    $this->actingAs($this->user)
        ->put(route('property-incomes.update', $income), ($this->income)(['type' => 'laundry', 'amount' => 75, 'property_id' => $otherProperty->id]))
        ->assertSessionHasNoErrors()
        ->assertRedirect(route('properties.payments', $this->property));

    expect($income->fresh())
        ->type->toBe('laundry')
        ->property_id->toBe($this->property->id)
        ->and((float) $income->fresh()->amount)->toBe(75.0);
});

test('cash income stays with the camp boss until an admin confirms the handover', function () {
    $admin = User::factory()->create(['company_id' => $this->property->company_id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);
    $cash = PropertyIncome::factory()->create(['property_id' => $this->property->id, 'amount' => 300, 'received_on' => '2026-09-28']);

    // Taken last month and not handed over yet, it is still listed this month.
    $this->actingAs($admin)
        ->get(route('properties.payments', $this->property))
        ->assertInertia(fn (Assert $page) => $page
            ->where('incoming.incomes.0.awaitsHandover', true)
            ->where('summary.incomes.withCampBoss', ['count' => 1, 'amount' => 300])
            ->where('summary.campBoss.toHandOver', 300)
            ->where('summary.income.propertyIncome', 0)
        );

    $this->actingAs($admin)
        ->post(route('properties.cash-handover.store', $this->property), ['incomes' => [$cash->id]])
        ->assertSessionHas('success', 'Cash of 300.00 from 1 receipt was confirmed as received.');

    expect($cash->fresh()->handed_over_to)->toBe($admin->id);

    $this->actingAs($admin)
        ->get(route('properties.payments', $this->property))
        ->assertInertia(fn (Assert $page) => $page
            ->has('incoming.incomes', 0)
            ->where('summary.campBoss.toHandOver', 0)
        );
});

test('another company’s income is not found', function () {
    $income = PropertyIncome::factory()->create();

    $this->actingAs($this->user)->get(route('property-incomes.edit', $income))->assertNotFound();
    $this->actingAs($this->user)->post(route('property-incomes.status', $income), ['status' => 'cancelled'])->assertNotFound();
});
