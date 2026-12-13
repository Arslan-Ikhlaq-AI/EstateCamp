<?php

use App\Models\Cheque;
use App\Models\HeadLease;
use App\Models\OtherPayment;
use App\Models\Property;
use App\Models\PropertyDocument;
use App\Models\User;
use App\Models\UserRole;
use App\Models\UtilityMeter;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 12, 13)->setTime(10, 0));

    $this->property = Property::factory()->create();
    $this->user = User::factory()->create(['company_id' => $this->property->company_id]);
});

test('saves a property\'s electricity and water meters, skipping empty rows, and changes or removes them on edit', function () {
    Storage::fake('public');

    $input = fn (array $meters) => [
        'name' => 'Sonapur Labour Camp',
        'code' => 'SNP-01',
        'country_code' => 'AE',
        'city' => 'Dubai',
        'address' => 'Camp 5, Muhaisnah 2',
        'ownership_type' => 'owned',
        'documents' => array_map(fn (string $type) => [
            'document_type' => $type,
            'file' => UploadedFile::fake()->create("{$type}.pdf", 100, 'application/pdf'),
        ], PropertyDocument::REQUIRED_TYPES),
        'meters' => $meters,
    ];

    $this->actingAs($this->user)
        ->post(route('properties.store'), $input([
            ['kind' => 'electricity', 'meter_number' => '10045571', 'account_number' => '2003991', 'provider' => 'DEWA'],
            ['kind' => 'electricity', 'meter_number' => '10045572'],
            ['kind' => 'water', 'meter_number' => '', 'account_number' => '', 'provider' => '', 'location' => ''],
        ]))
        ->assertSessionHasNoErrors();

    $property = Property::query()->where('code', 'SNP-01')->sole();

    expect($property->utilityMeters()->pluck('meter_number', 'kind')->all())->toBe(['electricity' => '10045572'])
        ->and($property->utilityMeters()->count())->toBe(2)
        ->and($property->utilityMeters()->first()->company_id)->toBe($property->company_id);

    $kept = $property->utilityMeters()->where('meter_number', '10045571')->sole();

    $this->actingAs($this->user)
        ->put(route('properties.update', $property), $input([
            ['id' => $kept->id, 'kind' => 'electricity', 'meter_number' => '10045571', 'location' => 'Block A'],
            ['kind' => 'water', 'meter_number' => 'W-88120'],
        ]))
        ->assertSessionHasNoErrors();

    expect($property->utilityMeters()->inListOrder()->pluck('meter_number')->all())->toBe(['10045571', 'W-88120'])
        ->and($kept->refresh()->location)->toBe('Block A');

    $this->actingAs($this->user)
        ->put(route('properties.update', $property), $input([['kind' => 'water', 'account_number' => '55']]))
        ->assertSessionHasErrors('meters.0.meter_number');
});

test('lists every meter for the month empty until its bill is paid, then counts it in the expenses', function () {
    $electricity = UtilityMeter::factory()->for($this->property)->create(['meter_number' => '10045571']);
    UtilityMeter::factory()->water()->for($this->property)->create(['meter_number' => 'W-88120']);
    $page = fn () => $this->actingAs($this->user)->get(route('properties.payments', ['property' => $this->property, 'tab' => 'out']));

    $page()->assertInertia(fn (Assert $page) => $page
        ->has('outgoing.meters', 2)
        ->where('outgoing.meters.0.meter.meter_number', '10045571')
        ->where('outgoing.meters.0.month', '2026-12')
        ->where('outgoing.meters.0.bill', null)
        ->where('outgoing.meters.1.meter.kind', 'water')
        ->where('summary.utilities.toPay', 2)
    );

    $this->actingAs($this->user)
        ->from(route('properties.payments', $this->property))
        ->post(route('utility-bills.store', $this->property), [
            'utility_meter_id' => $electricity->id,
            'billing_month' => '2026-12',
            'amount' => 1840.5,
            'method' => 'cash',
            'paid_on' => '2026-12-13',
            'meter_reading' => '48211',
        ])
        ->assertSessionHasNoErrors();

    $bill = OtherPayment::query()->sole();

    expect($bill->type)->toBe('electricity')
        ->and($bill->status)->toBe('paid')
        ->and($bill->utility_meter_id)->toBe($electricity->id)
        ->and($bill->billing_month->toDateString())->toBe('2026-12-01')
        ->and($bill->meter_reading)->toBe('48211');

    $page()->assertInertia(fn (Assert $page) => $page
        ->where('outgoing.meters.0.bill.amount', 1840.5)
        ->where('outgoing.meters.0.bill.reading', '48211')
        ->where('outgoing.meters.0.bill.awaitsHandover', true)
        ->has('outgoing.expenses', 0)
        ->where('summary.utilities.toPay', 1)
        ->where('summary.expenses.utilities', 1840.5)
        ->where('summary.campBoss.spent', 1840.5)
    );

    $this->actingAs($this->user)
        ->post(route('utility-bills.store', $this->property), [
            'utility_meter_id' => $electricity->id,
            'billing_month' => '2026-12',
            'amount' => 10,
            'method' => 'cash',
            'paid_on' => '2026-12-13',
        ])
        ->assertSessionHasErrors('amount');
});

test('undoes a meter bill until it is settled in a cash handover', function () {
    $meter = UtilityMeter::factory()->for($this->property)->create();
    $bill = OtherPayment::factory()->paid()->for($this->property)->create([
        'type' => 'electricity',
        'utility_meter_id' => $meter->id,
        'billing_month' => '2026-12-01',
    ]);

    $this->actingAs($this->user)->post(route('utility-bills.undo', $bill))->assertSessionHasNoErrors();

    expect($bill->refresh()->status)->toBe('cancelled');

    $settled = OtherPayment::factory()->paid()->for($this->property)->create([
        'type' => 'electricity',
        'utility_meter_id' => $meter->id,
        'billing_month' => '2026-12-01',
        'handed_over_at' => now(),
    ]);

    $this->actingAs($this->user)->post(route('utility-bills.undo', $settled))->assertSessionHasErrors('bill');

    expect($settled->refresh()->status)->toBe('paid');
});

test('a meter of another property cannot be paid here', function () {
    $elsewhere = UtilityMeter::factory()->create();

    $this->actingAs($this->user)
        ->post(route('utility-bills.store', $this->property), [
            'utility_meter_id' => $elsewhere->id,
            'billing_month' => '2026-12',
            'amount' => 100,
            'method' => 'cash',
            'paid_on' => '2026-12-13',
        ])
        ->assertSessionHasErrors('utility_meter_id');

    expect(OtherPayment::query()->count())->toBe(0);
});

test('the bills page lists each property\'s meters for the month and pays every entered bill at once', function () {
    $other = Property::factory()->create(['company_id' => $this->property->company_id, 'name' => 'Zeta Camp']);
    $this->property->update(['name' => 'Alpha Camp']);
    $electricity = UtilityMeter::factory()->for($this->property)->create();
    $water = UtilityMeter::factory()->water()->for($this->property)->create();
    $elsewhere = UtilityMeter::factory()->for($other)->create();
    Property::factory()->create(['company_id' => $this->property->company_id, 'name' => 'No Meters Camp']);

    $this->actingAs($this->user)
        ->get(route('utility-bills.index', ['month' => '2026-11']))
        ->assertInertia(fn (Assert $page) => $page
            ->component('UtilityBills/Index')
            ->where('month', '2026-11')
            ->has('properties', 2)
            ->where('properties.0.name', 'Alpha Camp')
            ->has('properties.0.rows', 2)
            ->where('properties.0.rows.0.month', '2026-11')
            ->has('withoutMeters', 1)
            ->where('summary.toPay', 3)
        );

    $this->actingAs($this->user)
        ->get(route('utility-bills.index', ['month' => '2027-03']))
        ->assertInertia(fn (Assert $page) => $page->where('month', '2026-12'));

    $this->actingAs($this->user)
        ->post(route('utility-bills.pay'), [
            'billing_month' => '2026-11',
            'paid_on' => '2026-12-13',
            'bills' => [
                ['utility_meter_id' => $electricity->id, 'amount' => 900, 'method' => 'bank_transfer'],
                ['utility_meter_id' => $water->id, 'amount' => 300, 'method' => 'cash', 'meter_reading' => '1200'],
                ['utility_meter_id' => $elsewhere->id, 'amount' => 450, 'method' => 'cheque'],
            ],
        ])
        ->assertSessionHasNoErrors();

    expect(OtherPayment::query()->where('property_id', $this->property->id)->sum('amount'))->toEqual(1200)
        ->and(OtherPayment::query()->where('property_id', $other->id)->value('billing_month')->toDateString())->toBe('2026-11-01');

    $this->actingAs($this->user)
        ->get(route('utility-bills.index', ['month' => '2026-11']))
        ->assertInertia(fn (Assert $page) => $page->where('summary.toPay', 0)->where('summary.paid.amount', 1650));

    $this->actingAs($this->user)
        ->post(route('utility-bills.pay'), [
            'billing_month' => '2026-11',
            'paid_on' => '2026-12-13',
            'bills' => [['utility_meter_id' => $water->id, 'amount' => 10, 'method' => 'cash']],
        ])
        ->assertSessionHasErrors('bills.0.amount');
});

test('a paid meter bill comes off its property\'s profit on the analyze page', function () {
    $meter = UtilityMeter::factory()->for($this->property)->create();

    $this->actingAs($this->user)->post(route('utility-bills.pay'), [
        'billing_month' => '2026-12',
        'paid_on' => '2026-12-13',
        'bills' => [['utility_meter_id' => $meter->id, 'amount' => 700, 'method' => 'cash']],
    ])->assertSessionHasNoErrors();

    $this->actingAs($this->user)
        ->get(route('analyze', ['period' => 'this_month']))
        ->assertInertia(fn (Assert $page) => $page->where('totals.spending.utilities', 700));
});

test('another company\'s meter cannot be paid from the bills page', function () {
    $foreign = UtilityMeter::factory()->create();

    $this->actingAs($this->user)
        ->post(route('utility-bills.pay'), [
            'billing_month' => '2026-12',
            'paid_on' => '2026-12-13',
            'bills' => [['utility_meter_id' => $foreign->id, 'amount' => 100, 'method' => 'cash']],
        ])
        ->assertSessionHasErrors('bills.0.utility_meter_id');
});

test('each bill row on the bills page carries the meter\'s bill from the month before', function () {
    $meter = UtilityMeter::factory()->for($this->property)->create();
    UtilityMeter::factory()->water()->for($this->property)->create();
    OtherPayment::factory()->paid()->for($this->property)->create([
        'type' => 'electricity',
        'utility_meter_id' => $meter->id,
        'billing_month' => '2026-11-01',
        'amount' => 910,
    ]);

    $this->actingAs($this->user)
        ->get(route('utility-bills.index'))
        ->assertInertia(fn (Assert $page) => $page
            ->where('properties.0.rows.0.lastAmount', 910)
            ->where('properties.0.rows.1.lastAmount', null)
        );
});

test('a camp boss pays money out in cash only: never by bank transfer or cheque, nor marks a cheque paid out', function () {
    $meter = UtilityMeter::factory()->for($this->property)->create();
    $boss = User::factory()->create(['company_id' => $this->property->company_id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id]);
    $boss->properties()->sync([$this->property->id]);
    $pay = fn (string $method) => $this->actingAs($boss)->post(route('utility-bills.store', $this->property), [
        'utility_meter_id' => $meter->id,
        'billing_month' => '2026-12',
        'amount' => 900,
        'method' => $method,
        'paid_on' => '2026-12-13',
    ]);

    $this->actingAs($boss)->get(route('properties.payments', ['property' => $this->property, 'tab' => 'out']))
        ->assertInertia(fn (Assert $page) => $page
            ->where('billPaymentMethods', ['cash'])
            ->where('otherPaymentMethods', ['cash'])
            ->where('auth.paysOutInCashOnly', true)
        );

    $pay('bank_transfer')->assertSessionHasErrors(['method' => 'A camp boss pays money out in cash only.']);
    $pay('cheque')->assertSessionHasErrors('method');
    $pay('cash')->assertSessionHasNoErrors();

    $lease = HeadLease::factory()->create(['property_id' => $this->property->id]);
    $cheque = Cheque::factory()->forAgreement($lease)->create(['amount' => 5000]);
    $boss->forceFill(['permissions' => ['properties.view', 'cheques.view', 'cheques.status']])->save();

    $this->actingAs($boss->fresh())->post(route('cheques.settle', $cheque), ['date' => '2026-12-13'])->assertSessionHasErrors(['cheque' => 'A camp boss pays money out in cash only, so cannot mark a cheque paid out.']);
    expect($cheque->fresh()->status)->not->toBe('cleared');
});

test('the property page shows its meters up front with whether this month\'s bill is paid', function () {
    $electricity = UtilityMeter::factory()->for($this->property)->create(['meter_number' => '10045571']);
    UtilityMeter::factory()->water()->for($this->property)->create(['meter_number' => 'W-88120']);

    $this->actingAs($this->user)
        ->post(route('utility-bills.store', $this->property), [
            'utility_meter_id' => $electricity->id,
            'billing_month' => '2026-12',
            'amount' => 1840.5,
            'method' => 'cash',
            'paid_on' => '2026-12-13',
        ])
        ->assertSessionHasNoErrors();

    $this->actingAs($this->user)
        ->get(route('properties.show', $this->property))
        ->assertInertia(fn (Assert $page) => $page
            ->where('meters.month', '2026-12')
            ->has('meters.list', 2)
            ->where('meters.list.0.meter_number', '10045571')
            ->where('meters.list.0.bill.amount', 1840.5)
            ->where('meters.list.1.kind', 'water')
            ->where('meters.list.1.bill', null)
        );
});
