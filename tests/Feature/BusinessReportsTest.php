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
use App\Models\Room;
use App\Models\RoomRental;
use App\Models\SalaryPayment;
use App\Models\StaffMember;
use App\Models\User;
use App\Models\UserRole;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 3, 16)->setTime(10, 0));

    $this->company = Company::factory()->create();
    $this->user = User::factory()->create(['company_id' => $this->company->id]);
    $this->camp = Property::factory()->create(['company_id' => $this->company->id, 'name' => 'Al Quoz Camp']);
    $this->residence = Property::factory()->create(['company_id' => $this->company->id, 'name' => 'Jebel Ali Residence']);
    $room = fn (Property $property, string $number, array $details = []) => Room::factory()->create(['company_id' => $this->company->id, 'property_id' => $property->id, 'room_number' => $number, 'capacity' => 4, 'status' => 'active', 'monthly_rent' => 900, ...$details]);
    $this->rooms = [$room($this->camp, '1'), $room($this->camp, '2'), $room($this->camp, '10'), $room($this->residence, '1'), $room($this->residence, '2', ['status' => 'under_maintenance'])];

    // A year at 4,000 a month: 3,000 in the camp and 1,000 in the residence. Six months are paid in January.
    $client = Client::factory()->create(['company_id' => $this->company->id, 'name' => 'Gulf Builders']);
    $this->contract = Contract::factory()->active()->create(['client_id' => $client->id, 'start_date' => '2026-01-01', 'end_date' => '2026-12-31', 'payments_per_year' => 2, 'people_count' => 8]);
    $line = fn (Room $room, float $rate) => ContractLine::factory()->create(['contract_id' => $this->contract->id, 'property_id' => $room->property_id, 'unit_type' => 'room', 'room_id' => $room->id, 'monthly_rate' => $rate, 'vat_rate' => 0, 'start_date' => '2026-01-01', 'end_date' => '2026-12-31']);
    $line($this->rooms[0], 3000);
    $line($this->rooms[3], 1000);
    $this->contract->invoiceThrough(now());
    $payment = new Payment(['received_on' => '2026-01-05', 'amount' => 24000, 'method' => 'cash', 'status' => 'cleared']);
    $payment->forceFill(['company_id' => $this->company->id, 'client_id' => $client->id, 'contract_id' => $this->contract->id, 'payment_number' => Payment::nextNumber($this->company->id, $payment->received_on)])->save();
    $payment->allocate([$this->contract->invoices()->sole()->id => 24000]);

    // Short term at 1,000 a month from 1 to 10 March, paid in full.
    $tenant = Client::factory()->create(['company_id' => $this->company->id, 'name' => 'Ravi Kumar']);
    $this->rental = RoomRental::factory()->forRooms($this->rooms[1])->create(['client_id' => $tenant->id, 'monthly_rent' => 1000, 'vat_rate' => 0, 'start_date' => '2026-03-01', 'people_count' => 1]);
    $this->rental->recordPayment(['paid_on' => '2026-03-01', 'amount' => 400, 'purpose' => 'rent', 'method' => 'cash']);
    $this->rental->forceFill(['status' => 'ended', 'moved_out_on' => '2026-03-11'])->save();

    // The landlord is owed 120,000 for the year and has had half of it.
    $landlord = Landlord::factory()->create(['company_id' => $this->company->id, 'name' => 'Al Habtoor']);
    $this->lease = HeadLease::factory()->create(['company_id' => $this->company->id, 'property_id' => $this->camp->id, 'landlord_id' => $landlord->id, 'status' => 'active', 'start_date' => '2026-01-01', 'end_date' => '2026-12-31', 'rent_free_months' => 0, 'annual_rent' => 120000, 'payments_per_year' => 2]);
    foreach ([['2026-01-01', 'cleared', '2026-01-03'], ['2026-07-01', 'issued', null]] as $index => [$date, $status, $clearedOn]) {
        (new Cheque)->forceFill([
            'company_id' => $this->company->id, 'direction' => 'issued', 'chequeable_type' => 'head_lease', 'chequeable_id' => $this->lease->id,
            'purpose' => 'rent', 'sequence' => $index + 1, 'cheque_date' => $date, 'amount' => 60000, 'cheque_number' => "00012{$index}", 'status' => $status, 'cleared_on' => $clearedOn,
        ])->save();
    }

    $this->props = fn (string $report, array $query = []): array => $this->actingAs($this->user)->get(route("reports.{$report}", $query))->assertOk()->viewData('page')['props'];
});

describe('contracts', function () {
    $numbers = fn (array $query): array => collect((test()->props)('contracts', $query)['agreements']['data'])->pluck('number')->sort()->values()->all();

    test('lists money coming in and going out, with what each is worth, what was paid and what is left', function () {
        $report = ($this->props)('contracts');
        $figures = collect($report['agreements']['data'])->mapWithKeys(fn (array $row) => [$row['kind'] => [$row['direction'], $row['state'], (float) $row['monthly'], (float) $row['value'], (float) $row['moved'], (float) $row['left']]]);

        expect($figures->all())->toEqualCanonicalizing([
            'contract' => ['in', 'running', 4000.0, 48000.0, 24000.0, 24000.0],
            'short_term' => ['in', 'ended', 1000.0, 322.58, 400.0, 0.0],
            'head_lease' => ['out', 'running', 10000.0, 120000.0, 60000.0, 60000.0],
        ])
            ->and(collect($report['agreements']['data'])->firstWhere('kind', 'head_lease')['next'])->toEqual(['date' => '2026-07-01', 'amount' => 60000])
            ->and((float) $report['totals']['in']['monthly'])->toBe(4000.0)
            ->and((float) $report['totals']['out']['left'])->toBe(60000.0);
    });

    test('narrows by direction, kind, where they stand, amount and name', function (array $query, array $kinds) use ($numbers) {
        $of = ['contract' => $this->contract->contract_number, 'short_term' => $this->rental->rental_number, 'head_lease' => $this->lease->lease_number];

        expect($numbers($query))->toBe(collect($kinds)->map(fn (string $kind) => $of[$kind])->sort()->values()->all());
    })->with([
        'we pay' => [['direction' => 'out'], ['head_lease']],
        'short term' => [['kind' => ['short_term']], ['short_term']],
        'finished' => [['state' => ['ended']], ['short_term']],
        'amount a month' => [['min' => '1000', 'max' => '4000'], ['contract', 'short_term']],
        'name' => [['search' => 'habtoor'], ['head_lease']],
        'in force in January' => [['period' => '2026-01'], ['contract', 'head_lease']],
        'began in March' => [['period' => '2026-03', 'dates' => 'started'], ['short_term']],
        'ended in March' => [['period' => '2026-03', 'dates' => 'ended'], ['short_term']],
    ]);

    test('counts only a property’s part of a contract in several', function () {
        $row = ($this->props)('contracts', ['property' => $this->residence->id])['agreements']['data'];

        expect($row)->toHaveCount(1)
            ->and([(float) $row[0]['monthly'], (float) $row[0]['value'], (float) $row[0]['moved'], (float) $row[0]['left']])->toBe([1000.0, 12000.0, 6000.0, 6000.0]);
    });

    test('separates what was paid in the dates from what was paid altogether', function () {
        $in = ($this->props)('contracts', ['period' => '2026-03'])['totals']['in'];

        expect([(float) $in['movedInPeriod'], (float) $in['moved']])->toBe([400.0, 24400.0]);
    });

    test('keeps drafts out until they are asked for', function () use ($numbers) {
        $this->contract->forceFill(['status' => 'draft'])->save();

        expect($numbers(['kind' => ['contract']]))->toBe([])
            ->and($numbers(['kind' => ['contract'], 'state' => ['draft']]))->toBe([$this->contract->contract_number]);
    });

    test('downloads every contract the filters leave', function () {
        $this->actingAs($this->user)->getJson(route('reports.contracts.download', ['direction' => 'in']))->assertOk()->assertJsonCount(2, 'rows');
    });
});

describe('occupancy', function () {
    test('counts the days each unit was let, up to today', function () {
        $report = ($this->props)('occupancy', ['period' => '2026-03']);
        $units = collect($report['units']['data'])->mapWithKeys(fn (array $unit) => ["{$unit['property']} {$unit['number']}" => [$unit['state'], $unit['daysLet'], $unit['days']]]);

        // Room 2 was let for 10 of March's 16 days so far, and rooms sort by number, not as text.
        expect($units->all())->toBe([
            'Al Quoz Camp 1' => ['occupied', 16, 16],
            'Al Quoz Camp 2' => ['vacant', 10, 16],
            'Al Quoz Camp 10' => ['vacant', 0, 16],
            'Jebel Ali Residence 1' => ['occupied', 16, 16],
            'Jebel Ali Residence 2' => ['out_of_service', 0, 16],
        ])
            ->and((float) $report['summary']['occupancyRate'])->toBe(50.0)
            ->and((float) $report['summary']['periodRate'])->toBe(65.6)
            ->and([$report['summary']['letInPeriod'], $report['summary']['newlyLet'], $report['summary']['freed'], $report['summary']['people']])->toBe([3, 1, 1, 8]);
    });

    test('reads a past period on its last day', function () {
        $report = ($this->props)('occupancy', ['period' => '2026-03-01..2026-03-10']);

        expect($report['measured']['on'])->toBe('2026-03-10')->and($report['summary']['occupied'])->toBe(3)->and((float) $report['summary']['rent'])->toBe(5000.0);
    });

    test('narrows the list, and leaves the rate alone', function () {
        $report = ($this->props)('occupancy', ['state' => ['vacant'], 'property' => $this->camp->id]);

        expect(collect($report['units']['data'])->pluck('number')->all())->toBe(['2', '10'])
            ->and($report['summary']['total'])->toBe(3)
            ->and((float) $report['summary']['occupancyRate'])->toBe(33.3)
            ->and(($this->props)('occupancy', ['search' => 'gulf'])['units']['total'])->toBe(2);
    });
});

describe('staff salaries', function () {
    beforeEach(function () {
        $person = fn (string $name, Property $property, float $salary) => StaffMember::factory()->atProperty($property)->create(['full_name' => $name, 'joined_on' => '2025-01-01', 'basic_salary' => $salary, 'housing_allowance' => 0, 'transport_allowance' => 0, 'other_allowance' => 0]);
        $person('Asif Khan', $this->camp, 2000);
        $person('Bilal Noor', $this->residence, 3000);
    });

    test('works out last month’s salaries when nobody has opened its payroll', function () {
        $report = ($this->props)('salaries');

        expect($report['period']['from'])->toBe('2026-02-01')
            ->and(collect($report['rows']['data'])->pluck('staff.name')->all())->toBe(['Asif Khan', 'Bilal Noor'])
            ->and([$report['totals']['people'], (float) $report['totals']['net'], (float) $report['totals']['left']])->toBe([2, 5000.0, 5000.0]);
    });

    test('adds up what is paid and left, by every filter', function () {
        ($this->props)('salaries');
        $salary = SalaryPayment::query()->whereRelation('staffMember', 'full_name', 'Bilal Noor')->whereDate('period', '2026-02-01')->sole();
        $salary->recordPayout(now(), 1200, 'cash');

        $partlyPaid = ($this->props)('salaries', ['status' => ['partial']]);

        expect([(float) $partlyPaid['totals']['net'], (float) $partlyPaid['totals']['paid'], (float) $partlyPaid['totals']['left']])->toBe([3000.0, 1200.0, 1800.0])
            ->and($partlyPaid['methods'])->toEqual([['method' => 'cash', 'count' => 1, 'amount' => 1200]])
            ->and(($this->props)('salaries', ['workplace' => "property:{$this->camp->id}"])['rows']['data'][0]['staff']['name'])->toBe('Asif Khan')
            ->and(($this->props)('salaries', ['min' => '2500'])['rows']['total'])->toBe(1)
            ->and(($this->props)('salaries', ['search' => 'bilal', 'view' => 'people'])['rows']['data'][0]['salaries'])->toBe(1);
    });
});

describe('the overall summary', function () {
    test('gives the profit, contracts and occupancy of a period', function () {
        $report = ($this->props)('summary', ['period' => '2026-01']);
        $contracts = collect($report['contracts'])->keyBy('kind');

        expect((float) $report['cash']['client_payment']['amount'])->toBe(24000.0)
            ->and((float) $report['cash']['landlord_rent']['amount'])->toBe(60000.0)
            ->and([$contracts['contract']['count'], $contracts['contract']['started'], $contracts['short_term']['count'], $contracts['head_lease']['count']])->toBe([1, 1, 0, 1])
            ->and([$report['occupancy']['on'], $report['occupancy']['occupied']])->toBe(['2026-01-31', 2]);
    });

    test('shares each property its part, so the properties add up to the company', function () {
        $report = ($this->props)('summary', ['period' => 'all']);
        $properties = collect($report['properties'])->mapWithKeys(fn (array $row) => [$row['name'] => [(float) $row['in'], (float) $row['out']]]);

        expect($properties->all())->toBe(['Al Quoz Camp' => [18400.0, 60000.0], 'Jebel Ali Residence' => [6000.0, 0.0]]);

        $residence = ($this->props)('summary', ['period' => 'all', 'property' => $this->residence->id]);

        expect((float) $residence['cash']['client_payment']['amount'])->toBe(6000.0)
            ->and($residence['occupancy']['total'])->toBe(2)
            ->and($residence['cheques'])->toBeNull()
            ->and($residence['staff'])->toBeNull();
    });
});

test('shows no other company’s figures', function () {
    $this->user = User::factory()->create(['company_id' => Company::factory()->create()->id]);

    expect(($this->props)('contracts')['totals']['count'])->toBe(0)
        ->and(($this->props)('occupancy')['summary']['total'])->toBe(0)
        ->and(($this->props)('summary', ['period' => 'all'])['properties'])->toBe([]);
});

test('keeps the company-wide reports from a camp boss, whose occupancy is their camp’s', function () {
    $this->user = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id]);
    $this->user->properties()->attach($this->residence);

    foreach (['contracts', 'salaries', 'summary'] as $report) {
        $this->actingAs($this->user)->get(route("reports.{$report}"))->assertForbidden();
    }

    expect(($this->props)('occupancy')['summary']['total'])->toBe(2);
});
