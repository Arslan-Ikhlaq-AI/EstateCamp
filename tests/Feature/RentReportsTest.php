<?php

use App\Models\Cheque;
use App\Models\Client;
use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\HeadLease;
use App\Models\Landlord;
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

    // On a contract at 4,000 a month in two properties, and short term at 1,000 a month; both pay six months in January.
    $client = Client::factory()->create(['company_id' => $this->company->id, 'name' => 'Gulf Builders']);
    $this->contract = Contract::factory()->active()->create(['client_id' => $client->id, 'payments_per_year' => 2]);
    ContractLine::factory()->create(['contract_id' => $this->contract->id, 'property_id' => $this->camp->id, 'monthly_rate' => 3000]);
    ContractLine::factory()->create(['contract_id' => $this->contract->id, 'property_id' => $this->residence->id, 'monthly_rate' => 1000]);
    $this->contract->invoiceThrough(now());

    $payment = new Payment(['received_on' => '2026-01-05', 'amount' => 24000, 'method' => 'cash', 'status' => 'cleared']);
    $payment->forceFill(['company_id' => $this->company->id, 'client_id' => $client->id, 'contract_id' => $this->contract->id, 'payment_number' => Payment::nextNumber($this->company->id, $payment->received_on)])->save();
    $payment->allocate([$this->contract->invoices()->sole()->id => 24000]);

    $tenant = Client::factory()->create(['company_id' => $this->company->id, 'name' => 'Ravi Kumar']);
    $this->rental = RoomRental::factory()->create(['property_id' => $this->camp->id, 'client_id' => $tenant->id, 'monthly_rent' => 1000, 'start_date' => '2026-01-10']);
    $this->rental->recordPayment(['paid_on' => '2026-01-10', 'amount' => 6000, 'purpose' => 'rent', 'method' => 'cash']);
    $this->rental->recordPayment(['paid_on' => '2026-01-12', 'amount' => 75, 'purpose' => 'other', 'method' => 'cash']);

    // The landlord is paid half the year's 100,000 in January.
    $landlord = Landlord::factory()->create(['company_id' => $this->company->id, 'name' => 'Al Habtoor']);
    $this->lease = HeadLease::factory()->create(['property_id' => $this->camp->id, 'landlord_id' => $landlord->id, 'annual_rent' => 100000, 'payments_per_year' => 2]);
    (new Cheque)->forceFill([
        'company_id' => $this->company->id, 'direction' => 'issued', 'chequeable_type' => 'head_lease', 'chequeable_id' => $this->lease->id,
        'purpose' => 'rent', 'sequence' => 1, 'period_start' => '2026-01-01', 'period_end' => '2026-06-30', 'cheque_date' => '2026-01-01',
        'amount' => 50000, 'cheque_number' => '000123', 'status' => 'cleared', 'cleared_on' => '2026-01-03',
    ])->save();

    $this->props = fn (string $report, array $query = []): array => $this->actingAs($this->user)->get(route("reports.{$report}", $query))->assertOk()->viewData('page')['props'];
    $this->total = fn (string $report, array $query = []): float => (float) ($this->props)($report, $query)['totals']['amount'];
});

test('rent collection shows six months paid in January in January only', function () {
    $january = ($this->props)('rent_collection', ['period' => '2026-01']);

    expect(array_map('floatval', array_column($january['totals']['kinds'], 'amount', 'kind')))->toBe(['contract' => 24000.0, 'short_term' => 6000.0])
        ->and(collect($january['payments']['data'])->map(fn (array $row) => [$row['party'], $row['agreement'], $row['from'], $row['to']])->all())->toBe([
            ['Ravi Kumar', $this->rental->rental_number, '2026-01-10', '2026-07-09'],
            ['Gulf Builders', $this->contract->contract_number, '2026-01-01', '2026-06-30'],
        ])
        ->and(($this->total)('rent_collection', ['period' => '2026-02']))->toBe(0.0)
        ->and(($this->total)('rent_collection', ['period' => '2026-01', 'kind' => 'short_term']))->toBe(6000.0)
        ->and(($this->total)('rent_collection', ['period' => '2026-01', 'property' => $this->residence->id]))->toBe(6000.0);
});

test('standard rent spreads the same rent evenly over its months', function () {
    $halfYear = ($this->props)('standard_rent', ['period' => '2026-01-01..2026-06-30']);

    expect($halfYear['months'])->toHaveCount(6)
        ->and(collect($halfYear['months'])->every(fn (array $month) => (float) $month['contract'] === 4000.0 && (float) $month['short_term'] === 1000.0))->toBeTrue()
        ->and((float) $halfYear['totals']['amount'])->toBe(30000.0)
        ->and(($this->total)('standard_rent', ['period' => '2026-02']))->toBe(5000.0)
        ->and(($this->total)('standard_rent', ['period' => '2026-02', 'property' => $this->residence->id]))->toBe(1000.0)
        // Any days chosen cover their whole months, and all time, which has no end, this month.
        ->and(($this->total)('standard_rent', ['period' => '2026-02-10..2026-02-12']))->toBe(5000.0)
        ->and(($this->props)('standard_rent', ['period' => 'all'])['period']['from'])->toBe('2026-03-01');
});

test('standard rent stops when the agreement does', function () {
    $this->contract->terminate(now()->setDate(2026, 4, 16));
    $this->rental->end(now()->setDate(2026, 3, 10));

    $months = collect(($this->props)('standard_rent', ['period' => 'this_year'])['months'])->keyBy('month');

    // Fifteen of April's thirty days on the contract; the short-term rental's last month ended on 9 March.
    expect((float) $months['2026-04']['contract'])->toBe(2000.0)
        ->and((float) $months['2026-05']['amount'])->toBe(0.0)
        ->and((float) $months['2026-02']['short_term'])->toBe(1000.0)
        ->and((float) $months['2026-03']['short_term'])->toBe(0.0);
});

test('rent to landlords follows the same two ways', function () {
    expect(($this->total)('landlord_rent_paid', ['period' => '2026-01']))->toBe(50000.0)
        ->and(($this->total)('landlord_rent_paid', ['period' => '2026-02']))->toBe(0.0)
        ->and(($this->total)('standard_landlord_rent', ['period' => '2026-02']))->toBe(8333.34)
        ->and(($this->total)('standard_landlord_rent', ['period' => 'this_year']))->toBe(100000.0);

    $this->lease->update(['status' => 'terminated']);

    // A terminated lease counts as far as its cleared cheques paid.
    expect(($this->total)('standard_landlord_rent', ['period' => 'this_year']))->toBe(50000.0);
});

test('the downloads hold what the filters leave', function (string $report, int $rows) {
    $this->actingAs($this->user)->getJson(route("reports.{$report}.download", ['period' => '2026-01']))->assertOk()->assertJsonCount($rows, 'rows');
})->with([['rent_collection', 2], ['standard_rent', 2], ['landlord_rent_paid', 1], ['standard_landlord_rent', 1]]);

test('camp roles and other companies see none of it', function () {
    $boss = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id]);
    $boss->forceFill(['permissions' => ['report_rent_collection.view']])->save();
    $stranger = User::factory()->create(['company_id' => Company::factory()->create()->id]);

    foreach (['rent_collection', 'standard_rent', 'landlord_rent_paid', 'standard_landlord_rent'] as $report) {
        $this->actingAs($boss->fresh())->get(route("reports.{$report}"))->assertForbidden();

        expect((float) $this->actingAs($stranger)->get(route("reports.{$report}", ['period' => '2026-01']))->viewData('page')['props']['totals']['amount'])->toBe(0.0);
    }
});
