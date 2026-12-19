<?php

use App\Models\Client;
use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\Deposit;
use App\Models\ExtraIncome;
use App\Models\HeadLease;
use App\Models\MaintenanceJob;
use App\Models\OtherPayment;
use App\Models\Payment;
use App\Models\Property;
use App\Models\PropertyType;
use App\Models\Room;
use App\Models\RoomRental;
use App\Models\SalaryPayment;
use App\Models\StaffMember;
use App\Models\User;
use App\Models\UserRole;
use Database\Seeders\DatabaseSeeder;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(10, 0));
});

describe('with a small portfolio', function () {
    beforeEach(function () {
        $this->company = Company::factory()->create();
        $this->user = User::factory()->create(['company_id' => $this->company->id]);
        $type = fn (string $slug) => PropertyType::query()->where('slug', $slug)->value('id');
        $this->camp = Property::factory()->create(['company_id' => $this->company->id, 'name' => 'Al Quoz Camp', 'property_type_id' => $type('worker_accommodation')]);
        $this->residence = Property::factory()->create(['company_id' => $this->company->id, 'name' => 'Jebel Ali Residence', 'property_type_id' => $type('staff_accommodation')]);

        // One contract renting in both: three quarters of its rent at the camp, a quarter at the residence.
        $this->contract = Contract::factory()->active()->create(['client_id' => Client::factory()->create(['company_id' => $this->company->id])]);
        ContractLine::factory()->create(['contract_id' => $this->contract->id, 'property_id' => $this->camp->id, 'monthly_rate' => 3000]);
        ContractLine::factory()->create(['contract_id' => $this->contract->id, 'property_id' => $this->residence->id, 'monthly_rate' => 1000]);

        $this->clientPayment = function (float $amount, string $receivedOn, ?Contract $contract = null): Payment {
            $payment = new Payment(['received_on' => $receivedOn, 'amount' => $amount, 'method' => 'bank_transfer', 'status' => 'cleared']);
            $payment->forceFill([
                'company_id' => $this->company->id,
                'client_id' => $contract?->client_id ?? Client::factory()->create(['company_id' => $this->company->id])->id,
                'contract_id' => $contract?->id,
                'payment_number' => Payment::nextNumber($this->company->id, $payment->received_on),
            ])->save();

            return $payment;
        };
    });

    test('shares each payment among the properties it pays for and sets their expenses against it', function () {
        // Settles the contract's invoices (allocated), then credit beyond them (tagged with the contract).
        $this->contract->collectPayment(4000, today(), 'bank_transfer');
        ($this->clientPayment)(2000, '2026-09-15', $this->contract);
        // A payment no contract can be found for.
        ($this->clientPayment)(700, '2026-08-01');

        $rental = RoomRental::factory()->create(['property_id' => $this->residence->id]);
        $rental->recordPayment(['paid_on' => '2026-09-01', 'amount' => 500, 'purpose' => 'rent', 'method' => 'cash']);

        // Kept under Extra payments, so none of it is revenue.
        ExtraIncome::factory()->create(['property_id' => $this->camp->id, 'amount' => 200, 'received_on' => '2026-10-01']);
        Deposit::factory()->forAgreement($this->contract, $this->residence->id)->create(['amount' => 500, 'received_on' => '2026-09-01']);
        MaintenanceJob::factory()->completed(300)->create(['property_id' => $this->camp->id, 'paid_on' => '2026-10-05']);
        OtherPayment::factory()->paid()->create(['property_id' => $this->residence->id, 'amount' => 100, 'payment_date' => '2026-10-06']);

        $this->actingAs($this->user)
            ->get(route('analyze'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Analyze/Index')
                ->where('properties.0.name', 'Al Quoz Camp')
                ->where('properties.0.revenue', 4500)
                ->where('properties.0.sources', ['contract_rent' => 4500, 'short_term' => 0, 'property_income' => 0])
                ->where('properties.0.expenses', 300)
                ->where('properties.0.spending.bills', 300)
                ->where('properties.0.net', 4200)
                ->where('properties.1.name', 'Jebel Ali Residence')
                ->where('properties.1.sources', ['contract_rent' => 1500, 'short_term' => 500, 'property_income' => 0])
                ->where('properties.1.spending.others', 100)
                ->where('properties.1.net', 1900)
                ->where('properties.0.sourceTimeline.9', ['contract_rent' => 3000, 'short_term' => 0, 'property_income' => 0])
                ->where('properties.1.sourceTimeline.8', ['contract_rent' => 500, 'short_term' => 500, 'property_income' => 0])
                ->where('unlinked.revenue', 700)
                ->where('totals.revenue', 7200)
                ->where('totals.expenses', 400)
                ->where('totals.net', 6800)
            );
    });

    test('opens on this year so far, by month, against the same days of last year', function () {
        ($this->clientPayment)(4000, '2026-02-10', $this->contract);
        ($this->clientPayment)(2000, '2025-02-20', $this->contract);
        // After today's date last year, so outside the comparison.
        ($this->clientPayment)(8000, '2025-11-01', $this->contract);

        $this->actingAs($this->user)
            ->get(route('analyze'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('period.name', 'this_year')
                ->where('through', '2026-10-17')
                ->where('isToDate', true)
                ->where('previousPeriod', ['from' => '2025-01-01', 'to' => '2025-10-17'])
                ->where('by', 'month')
                ->where('buckets', ['week', 'month'])
                ->has('timeline', 10)
                ->where('timeline.1', ['from' => '2026-02-01', 'to' => '2026-02-28', 'revenue' => 4000, 'expenses' => 0, 'previous' => 2000])
                ->where('timeline.9.to', '2026-10-17')
                ->where('totals.previous.revenue', 2000)
                ->where('properties.0.timeline.1', 3000)
                ->where('properties.0.previous.revenue', 1500)
                ->where('properties.0.previousTimeline.1', 1500)
                ->where('totals.previousTimeline.1', 2000)
            );
    });

    test('groups a chosen month by day, and refuses a grouping too coarse for it', function () {
        ($this->clientPayment)(400, '2026-09-03', $this->contract);

        $this->actingAs($this->user)
            ->get(route('analyze', ['period' => '2026-09', 'by' => 'month']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('isToDate', false)
                ->where('by', 'day')
                ->where('buckets', ['day', 'week'])
                ->has('timeline', 30)
                ->where('timeline.2.revenue', 400)
                ->where('previousPeriod', ['from' => '2026-08-01', 'to' => '2026-08-31'])
            );

        $this->actingAs($this->user)
            ->get(route('analyze', ['period' => '2026-09', 'by' => 'week']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('by', 'week')
                ->where('timeline.0.from', '2026-09-01')
                ->where('timeline.0.revenue', 400)
            );
    });

    test('divides contracts and landlord rent evenly over their months and leaves one-off costs where they were paid', function () {
        // 48,000 for the year, of which only one month was paid; the landlord gets 120,000 in two payments, none cleared yet.
        ($this->clientPayment)(4000, '2026-02-10', $this->contract);
        HeadLease::factory()->create(['property_id' => $this->camp->id, 'annual_rent' => 120000, 'payments_per_year' => 2]);
        MaintenanceJob::factory()->completed(300)->create(['property_id' => $this->camp->id, 'paid_on' => '2026-05-05']);
        OtherPayment::factory()->paid()->create(['property_id' => $this->residence->id, 'type' => 'electricity', 'amount' => 100, 'payment_date' => '2026-06-06']);
        $employee = StaffMember::factory()->create(['company_id' => $this->company->id, 'property_id' => $this->camp->id]);
        SalaryPayment::prepareMonth($this->company, now()->setDate(2026, 6, 1));
        $employee->salaryPayments()->sole()->recordPayout(now()->setDate(2026, 7, 1), 2500, 'cash');

        $standard = $this->actingAs($this->user)->get(route('analyze'))->assertOk()->viewData('page')['props']['standard'];
        $sums = fn (array $months) => collect($months)->map(fn (array $kinds) => (float) array_sum($kinds))->all();

        expect($standard['months'])->toHaveCount(12)
            ->and($standard['hasComingMonths'])->toBeTrue()
            ->and($sums($standard['totals']['revenue']))->toBe(array_fill(0, 12, 4000.0))
            ->and($sums($standard['properties'][$this->residence->id]['revenue']))->toBe(array_fill(0, 12, 1000.0))
            ->and($sums($standard['totals']['expense']))->toBe([10000.0, 10000.0, 10000.0, 10000.0, 10300.0, 10100.0, 12500.0, 10000.0, 10000.0, 10000.0, 10000.0, 10000.0])
            ->and((float) $standard['totals']['expense'][5]['bills'])->toBe(100.0)
            ->and((float) $standard['properties'][$this->camp->id]['expense'][6]['salaries'])->toBe(2500.0);

        // A month alone is charted alone, and one kind of property counts only its own.
        $residence = $this->get(route('analyze', ['period' => '2026-06', 'type' => 'staff_accommodation']))->viewData('page')['props']['standard'];

        expect($residence['months'])->toBe([['from' => '2026-06-01', 'to' => '2026-06-30']])
            ->and($sums($residence['totals']['revenue']))->toBe([1000.0])
            ->and($sums($residence['totals']['expense']))->toBe([100.0]);

        // Someone who may not see salaries gets no trace of them.
        $viewer = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id, 'permissions' => ['analyze.view']]);
        $viewer->properties()->sync([$this->camp->id]);
        $boss = $this->actingAs($viewer->fresh())->get(route('analyze'))->assertOk()->viewData('page')['props']['standard'];

        expect($boss['kinds']['expense'])->not->toContain('salaries')
            ->and($sums($boss['totals']['expense'])[6])->toBe(10000.0)
            ->and($sums($boss['totals']['revenue'])[0])->toBe(3000.0);
    });

    test('charts units, contracts, rent, repairs and staff for the whole portfolio and for each property', function () {
        $room = Room::factory()->create(['property_id' => $this->camp->id]);
        Room::factory()->create(['property_id' => $this->camp->id]);
        $rental = RoomRental::factory()->create(['property_id' => $this->camp->id, 'start_date' => '2026-09-10']);
        $rental->rooms()->sync([$room->id => ['company_id' => $this->company->id]]);
        MaintenanceJob::factory()->completed(300)->create(['property_id' => $this->camp->id, 'reported_on' => '2026-09-05']);
        MaintenanceJob::factory()->create(['property_id' => $this->residence->id, 'reported_on' => '2026-10-05']);
        $employee = StaffMember::factory()->create(['company_id' => $this->company->id, 'property_id' => $this->camp->id]);
        SalaryPayment::prepareMonth($this->company, now()->setDate(2026, 9, 1));
        $employee->salaryPayments()->sole()->recordPayout(today(), 1000, 'cash');
        $salary = (float) $employee->salaryPayments()->sole()->net_pay;

        $charts = $this->actingAs($this->user)->get(route('analyze'))->assertOk()->viewData('page')['props']['charts'];
        [$camp, $residence] = [$this->camp->id, $this->residence->id];

        expect($charts['steps'])->toHaveCount(10)
            ->and($charts['steps'][9])->toBe(['from' => '2026-10-01', 'to' => '2026-10-31'])
            // The contract's room in each property, and two more at the camp of which one is let short term from September.
            ->and($charts['occupancy']['all'])->toMatchArray(['total' => 4, 'occupied' => 3, 'available' => 1, 'occupancyRate' => 75.0])
            ->and(array_slice($charts['occupancy']['properties'][$camp]['steps'], 7))->toBe([1, 2, 2])
            // The contract rents in both properties: one contract in all, and one at each.
            ->and($charts['agreements']['all']['steps'][9])->toMatchArray(['contract' => 1, 'short_term' => 1])
            ->and($charts['agreements']['properties'][$residence]['steps'][9])->toMatchArray(['contract' => 1, 'short_term' => 0])
            ->and($charts['repairs']['all']['steps'][8])->toEqual(['finished' => 1, 'open' => 0])
            ->and($charts['repairs']['properties'][$residence]['steps'][9]['open'])->toEqual(1)
            ->and($charts['salaries']['properties'][$camp]['steps'][8])->toEqual(['paid' => 1000, 'left' => $salary - 1000])
            ->and($charts['staff']['all']['total'])->toBe($this->company->staffMembers()->count())
            ->and($charts['staff']['properties'][$camp]['total'])->toBe(1);

        // Charts of pages someone may not open are left out, and a camp boss counts only their camp.
        $viewer = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id, 'permissions' => ['analyze.view', 'contracts.view', 'maintenance.view']]);
        $viewer->properties()->sync([$camp]);
        $limited = $this->actingAs($viewer->fresh())->get(route('analyze'))->assertOk()->viewData('page')['props']['charts'];

        expect($limited)->toMatchArray(['occupancy' => null, 'rent' => null, 'salaries' => null, 'attendance' => null, 'staff' => null])
            ->and($limited['agreements']['kinds'])->toBe(['contract'])
            ->and(array_column($limited['repairs']['all']['steps'], 'open'))->each->toEqual(0);
    });

    test('shares the rent charged among the properties of a contract', function () {
        $invoice = $this->contract->generateNextInvoice();
        $invoice->forceFill(['due_date' => '2026-10-01', 'total' => 4000, 'amount_paid' => 1000])->save();

        $rent = $this->actingAs($this->user)->get(route('analyze'))->assertOk()->viewData('page')['props']['charts']['rent'];

        expect($rent['all']['steps'][9])->toEqual(['paid' => 1000, 'left' => 3000])
            ->and($rent['all']['late'])->toEqual(3000)
            ->and($rent['properties'][$this->residence->id]['steps'][9])->toEqual(['paid' => 250, 'left' => 750]);
    });

    test('reads one chart again for dates of its own', function () {
        ($this->clientPayment)(4000, '2026-09-15', $this->contract);
        $invoice = $this->contract->generateNextInvoice();
        $invoice->forceFill(['due_date' => '2026-09-03', 'total' => 4000, 'amount_paid' => 1000])->save();
        StaffMember::factory()->create(['company_id' => $this->company->id, 'property_id' => $this->camp->id, 'joined_on' => '2026-01-01', 'status' => 'resigned', 'left_on' => '2026-10-05']);
        $this->actingAs($this->user);
        $read = fn (string $section, string $period) => $this->getJson(route('analyze.chart', ['section' => $section, 'period' => $period]));

        $read('money', '2026-09')->assertOk()->assertJson(['period' => ['value' => '2026-09'], 'by' => 'day', 'totals' => ['revenue' => 4000], 'properties' => [['name' => 'Al Quoz Camp', 'revenue' => 3000]]]);
        $read('standard', '2026-08-10..2026-09-10')->assertOk()->assertJsonCount(2, 'standard.months');

        // Two weeks by day, with only the chart asked for.
        $read('rent', '2026-09-01..2026-09-14')->assertOk()
            ->assertJsonCount(14, 'charts.steps')
            ->assertJsonPath('charts.rent.all.steps.2', ['paid' => 1000, 'left' => 3000])
            ->assertJsonPath('charts.repairs', null);

        // Someone who has left since still counts on a day they worked here.
        $roles = fn (string $period) => $read('staff', $period)->assertOk()->json("charts.staff.properties.{$this->camp->id}.total") ?? 0;
        expect($roles('2026-09'))->toBe(1)->and($roles('2026-10'))->toBe(0);

        $read('ranking', '2026-09')->assertOk()->assertJsonStructure(['properties', 'charts' => ['occupancy' => ['all']]]);
        $this->getJson('/analyze/anything')->assertNotFound();

        // A chart of a page someone may not open cannot be read this way either.
        $viewer = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id, 'permissions' => ['analyze.view']]);
        $viewer->properties()->sync([$this->camp->id]);
        $this->actingAs($viewer->fresh())->getJson(route('analyze.chart', ['section' => 'salaries']))->assertForbidden();
        $this->getJson(route('analyze.chart', ['section' => 'money', 'period' => '2026-09']))->assertOk()->assertJsonPath('totals.revenue', 3000);
    });

    test('opens on the property in the address only when it is one shown', function () {
        $this->actingAs($this->user)->get(route('analyze', ['property' => $this->camp->id]))->assertInertia(fn (Assert $page) => $page->where('property', $this->camp->id)->has('properties', 2));
        $this->get(route('analyze', ['property' => $this->camp->id, 'type' => 'staff_accommodation']))->assertInertia(fn (Assert $page) => $page->where('property', null));
    });

    test('shows one kind of property, leaving out money of no property', function () {
        ($this->clientPayment)(4000, '2026-09-15', $this->contract);
        ($this->clientPayment)(700, '2026-09-15');

        $this->actingAs($this->user)
            ->get(route('analyze', ['type' => 'staff_accommodation']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('type', 'staff_accommodation')
                ->has('properties', 1)
                ->where('properties.0.name', 'Jebel Ali Residence')
                ->where('unlinked', null)
                ->where('totals.revenue', 1000)
                ->where('propertyTypes', [
                    ['value' => 'staff_accommodation', 'label' => $this->residence->propertyType->name, 'count' => 1],
                    ['value' => 'worker_accommodation', 'label' => $this->camp->propertyType->name, 'count' => 1],
                ])
            );
    });
});

test('counts every client payment of the demo company once, across its properties and those it has none for', function () {
    $this->seed(DatabaseSeeder::class);
    $admin = User::where('email', 'omar.rahman@horizonfm.test')->sole();
    $received = (float) Payment::query()
        ->where('company_id', $admin->company_id)
        ->where('status', 'cleared')
        ->whereBetween('received_on', ['2026-01-01', '2026-10-17'])
        ->sum('amount');

    $props = $this->actingAs($admin)->get(route('analyze'))->viewData('page')['props'];

    expect($props['totals']['sources']['contract_rent'])->toEqualWithDelta($received, 0.005)
        ->and($props['totals']['revenue'])->toEqualWithDelta(collect($props['properties'])->sum('revenue') + $props['unlinked']['revenue'], 0.05);
});
