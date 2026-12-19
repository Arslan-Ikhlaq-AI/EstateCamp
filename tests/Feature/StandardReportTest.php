<?php

use App\Models\Cheque;
use App\Models\Client;
use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\HeadLease;
use App\Models\Landlord;
use App\Models\MaintenanceContract;
use App\Models\OtherPayment;
use App\Models\Payment;
use App\Models\Property;
use App\Models\RoomRental;
use App\Models\User;
use App\Models\UserRole;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 3, 17)->setTime(10, 0));

    $this->company = Company::factory()->create();
    $this->user = User::factory()->create(['company_id' => $this->company->id]);
    $this->camp = Property::factory()->create(['company_id' => $this->company->id, 'name' => 'Al Quoz Camp']);
    $this->residence = Property::factory()->create(['company_id' => $this->company->id, 'name' => 'Jebel Ali Residence']);

    // A contract at 4,000 a month in two properties, paid three times a year: 16,000 in January.
    $client = Client::factory()->create(['company_id' => $this->company->id, 'name' => 'Gulf Builders']);
    $this->contract = Contract::factory()->active()->create(['client_id' => $client->id, 'payments_per_year' => 3]);
    ContractLine::factory()->create(['contract_id' => $this->contract->id, 'property_id' => $this->camp->id, 'monthly_rate' => 3000]);
    ContractLine::factory()->create(['contract_id' => $this->contract->id, 'property_id' => $this->residence->id, 'monthly_rate' => 1000]);
    $this->contract->invoiceThrough(now());

    $payment = new Payment(['received_on' => '2026-01-05', 'amount' => 16000, 'method' => 'cash', 'status' => 'cleared']);
    $payment->forceFill(['company_id' => $this->company->id, 'client_id' => $client->id, 'contract_id' => $this->contract->id, 'payment_number' => Payment::nextNumber($this->company->id, $payment->received_on)])->save();
    $payment->allocate([$this->contract->invoices()->sole()->id => 16000]);

    // Short term at 1,000 a month, with six months paid in January and 75 for something else.
    $tenant = Client::factory()->create(['company_id' => $this->company->id, 'name' => 'Ravi Kumar']);
    $this->rental = RoomRental::factory()->create(['property_id' => $this->camp->id, 'client_id' => $tenant->id, 'monthly_rent' => 1000, 'start_date' => '2026-01-10']);
    $this->rental->recordPayment(['paid_on' => '2026-01-10', 'amount' => 6000, 'purpose' => 'rent', 'method' => 'cash']);
    $this->rental->recordPayment(['paid_on' => '2026-01-12', 'amount' => 75, 'purpose' => 'other', 'method' => 'cash']);

    // The landlord is paid a third of the year's 100,000 in January, and the contractor a quarter of 12,000.
    $landlord = Landlord::factory()->create(['company_id' => $this->company->id, 'name' => 'Al Habtoor']);
    $this->lease = HeadLease::factory()->create(['property_id' => $this->camp->id, 'landlord_id' => $landlord->id, 'annual_rent' => 100000, 'payments_per_year' => 3]);
    $this->amc = MaintenanceContract::factory()->create(['property_id' => $this->camp->id, 'start_date' => '2026-01-01', 'end_date' => '2026-12-31', 'contract_value' => 12000]);

    $cheque = fn (string $type, int $id, float $amount, string $until) => (new Cheque)->forceFill([
        'company_id' => $this->company->id, 'direction' => 'issued', 'chequeable_type' => $type, 'chequeable_id' => $id,
        'purpose' => 'rent', 'sequence' => 1, 'period_start' => '2026-01-01', 'period_end' => $until, 'cheque_date' => '2026-01-01',
        'amount' => $amount, 'cheque_number' => '000123', 'status' => 'cleared', 'cleared_on' => '2026-01-03',
    ])->save();
    $cheque('head_lease', $this->lease->id, 33333.33, '2026-04-30');
    $cheque('maintenance_contract', $this->amc->id, 3000, '2026-03-31');

    $expense = fn (string $type, float $amount) => OtherPayment::factory()->create(['property_id' => $this->residence->id, 'type' => $type, 'amount' => $amount, 'payment_date' => '2026-02-10', 'status' => 'paid']);
    $expense('electricity', 500);
    $expense('water', 200);
    $expense('cleaning', 80);

    $this->props = fn (array $query = [], string $report = 'standard'): array => $this->actingAs($this->user)->get(route("reports.{$report}", $query))->assertOk()->viewData('page')['props'];
    $this->amounts = fn (array $props, string $key = 'amount'): array => collect($props['statement'])->map(fn (array $line) => (float) $line[$key])->filter()->all();
});

test('a month shows its own part of every agreement and the bills paid in it', function () {
    $february = ($this->props)(['period' => '2026-02']);

    expect(($this->amounts)($february))->toEqual([
        'client_payment' => 4000.0, 'rental_payment' => 1000.0,
        'landlord_rent' => 8333.34, 'maintenance_contract' => 1000.0, 'bill' => 700.0, 'other_payment' => 80.0,
    ])
        // Only the bills and the expense were paid in February.
        ->and(($this->amounts)($february, 'moved'))->toEqual(['bill' => 700.0, 'other_payment' => 80.0])
        ->and(collect($february['types'])->map(fn (array $type) => [$type['category'], $type['type'], (float) $type['amount']])->all())->toBe([
            ['bill', 'electricity', 500.0], ['bill', 'water', 200.0], ['other_payment', 'cleaning', 80.0],
        ])
        ->and(collect($february['agreements']['data'])->map(fn (array $row) => [$row['party'], $row['paymentsPerYear'], (float) $row['amount']])->all())->toBe([
            ['Gulf Builders', 3, 4000.0], ['Ravi Kumar', 12, 1000.0], ['Al Habtoor', 3, 8333.34], [$this->amc->vendor_name, 4, 1000.0],
        ]);
});

test('what was really paid is beside the standard amount', function () {
    $january = ($this->props)(['period' => '2026-01']);

    expect((float) $january['statement']['client_payment']['moved'])->toBe(16000.0)
        ->and((float) $january['statement']['landlord_rent']['moved'])->toBe(33333.33)
        // The 75 is no rent, so it counts in the month it was paid.
        ->and((float) $january['statement']['rental_payment']['amount'])->toBe(1075.0)
        ->and((float) $january['statement']['rental_payment']['moved'])->toBe(6075.0);
});

test('a whole year comes to the agreed amounts, by month and by property', function () {
    $year = ($this->props)(['period' => 'this_year']);
    $statement = ($this->amounts)($year);

    expect($statement['client_payment'])->toBe(48000.0)
        ->and($statement['landlord_rent'])->toBe(100000.0)
        ->and($statement['maintenance_contract'])->toBe(12000.0)
        ->and($year['hasComingMonths'])->toBeTrue()
        ->and($year['months'])->toHaveCount(12)
        ->and(collect($year['months'])->sum('in'))->toEqualWithDelta($statement['client_payment'] + $statement['rental_payment'], 0.01)
        ->and(collect($year['months'])->sum('out'))->toEqualWithDelta(112780, 0.01)
        ->and(collect($year['properties'])->mapWithKeys(fn (array $row) => [$row['name'] => [(float) $row['in'], (float) $row['out']]])->all())->toEqual([
            'Al Quoz Camp' => [36000.0 + $statement['rental_payment'], 112000.0],
            'Jebel Ali Residence' => [12000.0, 780.0],
        ]);
});

test('the filters narrow every figure', function () {
    expect(($this->amounts)(($this->props)(['period' => '2026-02', 'property' => $this->residence->id])))->toEqual(['client_payment' => 1000.0, 'bill' => 700.0, 'other_payment' => 80.0])
        ->and(($this->amounts)(($this->props)(['period' => '2026-02', 'category' => ['landlord_rent']])))->toEqual(['landlord_rent' => 8333.34])
        ->and(($this->props)(['period' => '2026-02', 'search' => 'ravi'])['agreements']['total'])->toBe(1)
        // Any days chosen cover their whole months, and all time, which has no end, this month.
        ->and(($this->amounts)(($this->props)(['period' => '2026-02-10..2026-02-12']))['client_payment'])->toBe(4000.0)
        ->and(($this->props)(['period' => 'all'])['period']['from'])->toBe('2026-03-01');

    $this->getJson(route('reports.standard.download', ['period' => '2026-02', 'category' => ['client_payment', 'rental_payment']]))->assertOk()->assertJsonCount(2, 'agreements');
});

test('an agreement stops counting when it stops', function () {
    $this->contract->terminate(now()->setDate(2026, 4, 16));
    $this->rental->end(now()->setDate(2026, 3, 10));
    $this->lease->update(['status' => 'terminated']);
    $this->amc->update(['status' => 'cancelled']);

    $months = collect(($this->props)(['period' => 'this_year'])['months'])->keyBy('month')->map(fn (array $month) => array_map('floatval', $month['categories']));

    // Fifteen of April's thirty days on the contract; the lease and the maintenance contract as far as their cleared cheques paid.
    expect($months['2026-04']['client_payment'])->toBe(2000.0)
        ->and($months['2026-05']['client_payment'])->toBe(0.0)
        ->and($months['2026-02']['rental_payment'])->toBe(1000.0)
        ->and($months['2026-03']['rental_payment'])->toBe(0.0)
        ->and($months['2026-04']['landlord_rent'])->toBe(8333.33)
        ->and($months['2026-05']['landlord_rent'])->toBe(0.0)
        ->and($months['2026-03']['maintenance_contract'])->toBe(1000.0)
        ->and($months['2026-04']['maintenance_contract'])->toBe(0.0);
});

test('the income report has the same bills and only the money that moved', function () {
    $february = ($this->props)(['period' => '2026-02'], 'income');
    $january = ($this->props)(['period' => '2026-01', 'method' => ['cash']], 'income');
    $residence = ($this->props)(['period' => '2026-01', 'property' => $this->residence->id], 'income');

    expect(($this->amounts)($february))->toEqual(['bill' => 700.0, 'other_payment' => 80.0])
        ->and(collect($february['types'])->where('category', 'bill')->pluck('amount', 'type')->map(fn ($amount) => (float) $amount)->all())->toBe(['electricity' => 500.0, 'water' => 200.0])
        ->and(($this->amounts)($january))->toEqual(['client_payment' => 16000.0, 'rental_payment' => 6075.0])
        ->and($january['invoiced'])->toBeNull()
        ->and(($this->amounts)($residence))->toEqual(['client_payment' => 4000.0])
        ->and(collect(($this->props)(['period' => '2026-01'], 'income')['properties'])->mapWithKeys(fn (array $row) => [$row['name'] => [(float) $row['in'], (float) $row['out']]])->all())->toEqual([
            'Al Quoz Camp' => [18075.0, 36333.33],
            'Jebel Ali Residence' => [4000.0, 0.0],
        ]);
});

test('camp roles and other companies see none of it', function () {
    $boss = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id]);
    $boss->forceFill(['permissions' => ['report_standard.view']])->save();

    $this->actingAs($boss->fresh())->get(route('reports.standard'))->assertForbidden();

    $this->user = User::factory()->create(['company_id' => Company::factory()->create()->id]);

    expect(($this->amounts)(($this->props)(['period' => '2026-01'])))->toBe([]);
});
