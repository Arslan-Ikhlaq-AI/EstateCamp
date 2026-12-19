<?php

use App\Models\Company;
use App\Models\RoomRental;
use App\Models\StaffMember;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\PropertySeeder;
use Database\Seeders\RoomRentalSeeder;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(10, 0));
    $this->seed(DatabaseSeeder::class);

    $this->admin = User::where('email', 'omar.rahman@horizonfm.test')->sole();
    $this->company = Company::findOrFail($this->admin->company_id);
});

/**
 * A staff member who signs in to the app but may not see the staff pages.
 */
function reportClerk(): User
{
    $property = test()->company->properties()->where('code', PropertySeeder::AL_QUOZ)->sole();
    $member = StaffMember::factory()->atProperty($property)->create(['joined_on' => '2025-01-01', 'email' => 'clerk@horizonfm.test']);
    $member->syncSignIn(true, 'self', true, 'password');

    return $member->user;
}

test('every report opens', function () {
    $reports = [
        'reports.summary' => 'Reports/Summary',
        'reports.payments' => 'Reports/Payments',
        'reports.income' => 'Reports/Income',
        'reports.standard' => 'Reports/Standard',
        'reports.vat' => 'Reports/Vat',
        'reports.receivables' => 'Reports/Receivables',
        'reports.contracts' => 'Reports/Contracts',
        'reports.occupancy' => 'Reports/Occupancy',
        'reports.maintenance' => 'Reports/Maintenance',
        'reports.salaries' => 'Reports/Salaries',
    ];

    foreach ($reports as $name => $component) {
        $this->actingAs($this->admin)
            ->get(route($name))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component($component));
    }
});

describe('the company summary', function () {
    test('opens on this month against last month, with everything at a glance', function () {
        $this->actingAs($this->admin)
            ->get(route('reports.summary'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('period.name', 'this_month')
                ->where('previousPeriod', ['from' => '2026-09-01', 'to' => '2026-09-30'])
                ->where('prepared', ['date' => '2026-10-17', 'time' => '14:00', 'by' => $this->admin->name])
                ->where('cash.client_payment', ['count' => 4, 'amount' => 28175])
                ->where('previousCash.rental_payment', ['count' => 1, 'amount' => 1500])
                ->where('occupancy.kinds.0.kind', 'room')
                ->where('occupancy.kinds.0.occupied', 9)
                ->where('occupancy.kinds.0.occupancyRate', 100)
                ->where('billing.receivables', [
                    'invoices' => ['count' => 5, 'amount' => 39800],
                    'overdue' => ['count' => 4, 'amount' => 38100],
                    'rent' => ['count' => 1, 'amount' => 1500],
                    'total' => 41300,
                ])
                ->where('cheques.bounced', ['count' => 1, 'amount' => 14700])
                ->where('maintenance.reported', 4)
                ->where('maintenance.open', 3)
                ->where('maintenance.urgent', 2)
                ->where('staff.headcount', 32)
                ->where('properties.1.code', PropertySeeder::JEBEL_ALI)
                ->where('properties.1.occupancy.occupancyRate', 80)
            );
    });

    test('covers all time with nothing to compare it to', function () {
        $this->actingAs($this->admin)
            ->get(route('reports.summary', ['period' => 'all']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('period.kind', 'all')
                ->where('previousPeriod', null)
                ->where('previousCash', null)
                ->where('contracts.0.kind', 'contract')
                ->where('contracts.0.count', 9)
            );
    });

    test('gives the share of working days the staff worked in the period', function () {
        $this->actingAs($this->admin)
            ->get(route('reports.summary', ['period' => '2026-09']))
            ->assertInertia(fn (Assert $page) => $page->where('staff.attendanceRate', 95));
    });

    test('leaves staff and salaries out for those who may not see the payroll', function () {
        $this->actingAs(reportClerk())
            ->get(route('reports.summary'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('canSeeStaff', false)
                ->where('staff', null)
                ->missing('cash.salary')
            );
    });
});

describe('income and expenditure', function () {
    test('states a month’s income and expenditure against the month before', function () {
        $this->actingAs($this->admin)
            ->get(route('reports.income', ['period' => '2026-09']))
            ->assertInertia(fn (Assert $page) => $page
                ->component('Reports/Income')
                ->where('previousPeriod', ['from' => '2026-08-01', 'to' => '2026-08-31'])
                ->where('statement.client_payment', ['count' => 6, 'amount' => 32380])
                ->where('statement.maintenance', ['count' => 1, 'amount' => 2400])
                ->where('previousStatement.client_payment.amount', 83980)
                ->has('months', 12)
                ->where('months.11.month', '2026-09')
                ->where('months.11.in', 33880)
                ->where('months.11.categories.rental_payment', 1500)
                ->where('payers.0', ['party' => 'Gulf Builders Contracting L.L.C.', 'count' => 1, 'amount' => 14700])
                ->where('invoiced', ['count' => 7, 'subtotal' => 46500, 'vat' => 1000, 'total' => 47500])
            );
    });

    test('shows how money moved and who was paid the most', function () {
        $this->actingAs($this->admin)
            ->get(route('reports.income'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('methods.out.cheque', 195000)
                ->where('payees.0', ['party' => 'Al Marsa Properties L.L.C.', 'count' => 1, 'amount' => 195000])
                ->where('statement.salary.count', 32)
            );
    });

    test('leaves salaries out for those who may not see the payroll', function () {
        $this->actingAs(reportClerk())
            ->get(route('reports.income'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('canSeeSalaries', false)
                ->missing('statement.salary')
                ->where('payees', fn ($payees) => $payees->pluck('party')->all() === ['Al Marsa Properties L.L.C.', 'In-house technician'])
            );
    });
});

describe('receivables', function () {
    test('ages what is owed today, by client and tenant', function () {
        $this->actingAs($this->admin)
            ->get(route('reports.receivables'))
            ->assertInertia(fn (Assert $page) => $page
                ->component('Reports/Receivables')
                ->where('asOf', '2026-10-17')
                ->where('totals.invoices', ['current' => 1700, 'days_1_30' => 22980, 'days_31_60' => 15120, 'days_61_90' => 0, 'over_90' => 0])
                ->where('totals.rent.days_1_30', 1500)
                ->where('parties.0.name', 'FreshFold Laundry Services L.L.C.')
                ->where('parties.0.buckets.days_31_60', 15120)
                ->where('parties', fn ($parties) => $parties->contains(fn ($party) => $party['name'] === RoomRentalSeeder::TENANT && $party['rentals'] === 1 && $party['oldestDue'] === '2026-10-01'))
                ->has('invoices', 5)
                ->where('invoices.0.daysPastDue', 32)
                ->where('invoices.0.bucket', 'days_31_60')
                ->where('rentals.0.client', RoomRentalSeeder::TENANT)
                ->where('rentals.0.daysPastDue', 16)
                ->where('cheques.bounced.count', 1)
            );
    });

    test('ages each unpaid month of rent from the day it fell due, settling the oldest first', function () {
        $rental = RoomRental::factory()->create(['start_date' => '2026-07-01', 'monthly_rent' => 1000]);
        $rental->recordPayment(['paid_on' => '2026-07-01', 'amount' => 1500, 'purpose' => 'rent', 'method' => 'cash']);

        $unpaid = collect($rental->unpaidRent())->map(fn (array $month) => [$month['dueOn']->toDateString(), $month['amount']])->all();

        expect($unpaid)->toBe([['2026-08-01', 500.0], ['2026-09-01', 1000.0], ['2026-10-01', 1000.0]]);
    });
});

describe('every payment', function () {
    $open = fn (array $filters = []) => test()->actingAs(test()->admin)
        ->get(route('reports.payments', ['period' => 'all', ...$filters]))
        ->assertOk()
        ->viewData('page')['props'];

    test('totals every payment listed, for the company and for one property', function () use ($open) {
        $property = $this->company->properties()->where('code', PropertySeeder::AL_QUOZ)->value('id');

        foreach ([[], ['property' => $property]] as $filters) {
            $report = $open($filters);
            $payments = collect($this->getJson(route('reports.payments.download', ['period' => 'all', ...$filters]))->json('payments'));

            foreach (['in', 'out'] as $direction) {
                $total = $report['totals'][$direction]['amount'];

                expect($total)->toBeGreaterThan(0)
                    ->and($payments->where('direction', $direction)->sum('amount'))->toEqualWithDelta($total, 0.05)
                    ->and(collect($report['months'])->sum($direction))->toEqualWithDelta($total, 0.05)
                    ->and(collect($report['methods'])->sum($direction))->toEqualWithDelta($total, 0.05);
            }
        }

        expect($payments->pluck('properties')->flatten()->unique()->count())->toBe(1);
    });

    test('keeps only the payments every filter lets through', function () use ($open) {
        $amounts = collect($open(['method' => ['cheque'], 'direction' => 'in', 'perPage' => 100])['transactions']['data'])->pluck('amount')->sort()->values();
        $min = $amounts->first() + 0.01;
        $max = $amounts->last();

        $report = $open(['method' => ['cheque'], 'direction' => 'in', 'min' => (string) $min, 'max' => (string) $max, 'sort' => 'amount', 'order' => 'asc', 'perPage' => 100]);
        $kept = $amounts->filter(fn ($amount) => $amount >= $min)->values();

        expect($kept)->not->toBeEmpty()
            ->and(collect($report['transactions']['data'])->pluck('amount')->all())->toEqual($kept->all())
            ->and(collect($report['transactions']['data'])->pluck('method')->unique()->all())->toBe(['cheque'])
            ->and($report['totals']['out']['count'])->toBe(0)
            ->and($report['totals']['in']['amount'])->toEqualWithDelta($kept->sum(), 0.01);
    });

    test('downloads every payment the filters leave, not one page of them', function () use ($open) {
        $count = $open(['direction' => 'out'])['totals']['count'];

        $this->actingAs($this->admin)
            ->getJson(route('reports.payments.download', ['period' => 'all', 'direction' => 'out']))
            ->assertOk()
            ->assertJsonCount($count, 'payments');

        expect($count)->toBeGreaterThan(25);
    });

    test('leaves salaries out for someone who may not see them', function () {
        $kinds = fn (User $user) => collect($this->actingAs($user)->get(route('reports.payments', ['period' => 'all']))->assertOk()->viewData('page')['props']['facets']['category'])->pluck('value');

        expect($kinds($this->admin))->toContain('salary')->and($kinds(reportClerk()))->not->toContain('salary');
    });
});

describe('occupancy', function () {
    test('measures each property and kind of unit, and how many people live under each client', function () {
        $this->actingAs($this->admin)
            ->get(route('reports.occupancy', ['kind' => ['room']]))
            ->assertInertia(fn (Assert $page) => $page
                ->component('Reports/Occupancy')
                ->where('measured', ['on' => '2026-10-17', 'from' => '2026-10-01', 'to' => '2026-10-17'])
                // The rest live in the shops and apartments of the same contracts.
                ->where('summary.people', 29)
                ->where('summary.total', 10)
                ->where('summary.occupied', 9)
                ->where('summary.available', 0)
                ->where('summary.outOfService', 1)
                ->where('summary.occupancyRate', 100)
                ->where('byProperty.0.occupancyRate', 100)
                ->has('kinds', 1)
                ->where('clients.0.name', 'Gulf Builders Contracting L.L.C.')
                ->where('clients.0.people', 15)
                ->where('clients.0.agreements', 1)
                ->has('trend', 12)
                ->where('trend.11', ['month' => '2026-10', 'occupied' => 9])
                ->where('units.total', 10)
            );
    });
});

describe('maintenance', function () {
    test('compares a period’s work with the one before', function () {
        $this->actingAs($this->admin)
            ->get(route('reports.maintenance', ['period' => 'last_month']))
            ->assertInertia(fn (Assert $page) => $page
                ->component('Reports/Maintenance')
                ->where('summary', ['reported' => 2, 'completed' => 2, 'open' => 3, 'urgent' => 2, 'averageDays' => 6.5, 'cost' => 2580, 'paid' => 2400, 'unpaid' => ['count' => 1, 'amount' => 650]])
                ->where('previous', ['reported' => 0, 'completed' => 0, 'averageDays' => null, 'cost' => 0, 'paid' => 0])
                ->where('vendors.0', ['name' => 'Shield Waterproofing L.L.C.', 'jobs' => 1, 'amount' => 2400, 'unpaid' => 0])
                ->where('categories', fn ($categories) => $categories->contains(fn ($category) => $category['slug'] === 'painting_civil' && $category['cost'] == 2400 && $category['averageDays'] == 12))
                ->where('trend.11', ['month' => '2026-09', 'reported' => 2, 'completed' => 2, 'cost' => 2580])
            );
    });

    test('shows the work still open by how long it has waited', function () {
        $this->actingAs($this->admin)
            ->get(route('reports.maintenance'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('summary.reported', 4)
                ->where('summary.cost', 650)
                ->where('vendors.0.unpaid', 650)
                ->where('backlog', ['days_0_7' => 3, 'days_8_30' => 0, 'days_31_90' => 0, 'over_90' => 0])
                ->where('oldestOpen.0.number', 'MNT-2026-0002')
                ->where('oldestOpen.0.days', 6)
            );
    });
});
