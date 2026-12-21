<?php

use App\Models\Cheque;
use App\Models\Client;
use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\HeadLease;
use App\Models\MaintenanceContract;
use App\Models\Property;
use App\Models\PropertyDocument;
use App\Models\Room;
use App\Models\RoomRental;
use App\Models\User;
use App\Models\UserRole;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\PortfolioSeeder;
use Inertia\Testing\AssertableInertia as Assert;

test('guests are redirected to the login page', function () {
    $this->get(route('dashboard'))->assertRedirect(route('login'));
});

test('users without a company see an empty dashboard', function () {
    $this->actingAs(User::factory()->create())
        ->get(route('dashboard'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Dashboard')
            ->where('company', null)
            ->missing('summary')
            ->where('notifications', [])
        );
});

describe('for the seeded demo company', function () {
    beforeEach(function () {
        $this->seed(PortfolioSeeder::class);
        letDemoRooms();

        $this->superAdmin = User::where('email', 'omar.rahman@horizonfm.test')->sole();
    });

    test('summarises occupancy, rent and documents', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Dashboard')
                ->where('company.name', 'Horizon Facilities Management')
                ->where('company.currency', 'AED')
                ->where('summary.properties', 2)
                ->where('summary.rooms', 10)
                ->where('summary.roomsUnderMaintenance', 1)
                ->where('summary.roomOccupancy', [
                    'total' => 10,
                    'occupied' => 4,
                    'available' => 5,
                    'outOfService' => 1,
                    'occupancyRate' => 44.4,
                ])
                ->where('summary.unitOccupancy', [
                    'total' => 23,
                    'occupied' => 10,
                    'available' => 10,
                    'outOfService' => 3,
                    'occupancyRate' => 50,
                ])
                ->where('summary.rentRoll', 11100)
                ->where('summary.potentialRent', 21100)
                ->where('summary.documents', ['total' => 6, 'expiring' => 1, 'expired' => 0])
            );
    });

    test('lists every property, room type, room, document and team member', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('dashboard'))
            ->assertInertia(fn (Assert $page) => $page
                ->has('properties', 2)
                ->where('properties.0.name', 'Al Quoz Worker Village')
                ->where('properties.0.roomOccupancy.occupied', 3)
                ->where('properties.0.roomOccupancy.total', 5)
                ->where('properties.0.roomOccupancy.occupancyRate', 75)
                ->where('properties.0.rentRoll', 9600)
                ->has('roomTypes', 1)
                ->where('roomTypes.0.slug', 'dormitory')
                ->has('rooms', 10)
                ->where('rooms.0.photoUrl', '/images/demo/room-dormitory.svg')
                ->has('documents', 6)
                ->where('documents.0.status', 'expiring')
                ->where('documents.5.status', 'no_expiry')
                ->has('team', 2)
                ->where('team.0.role', 'Super Admin')
            );
    });

    test('ignores other companies', function () {
        $otherProperty = Property::factory()->create();
        Room::factory()->count(3)->for($otherProperty)->create(['status' => 'under_maintenance']);
        PropertyDocument::factory()->for($otherProperty)->create(['expires_on' => today()->addDays(5)]);

        $this->actingAs($this->superAdmin)
            ->get(route('dashboard'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('summary.rooms', 10)
                ->where('summary.documents.total', 6)
                ->has('properties', 2)
                ->has('notifications', 2)
            );

        expect(Company::count())->toBe(2);
    });

    test('shares the company, role and notifications with every page', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('payments.index'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('auth.company.name', 'Horizon Facilities Management')
                ->where('auth.company.logo_url', '/images/demo/horizon-fm-logo.svg')
                ->where('auth.role', 'Super Admin')
                ->missing('auth.user.company')
                ->has('notifications', 2)
                ->where('notifications.0.type', 'document_expiring')
                ->where('notifications.0.severity', 'warning')
                ->where('notifications.0.days', 30)
                ->where('notifications.1.type', 'room_maintenance')
            );
    });

    test('puts expired documents first', function () {
        $property = Property::where('code', 'HFM-AQZ-01')->sole();

        PropertyDocument::factory()->for($property)->create([
            'title' => 'Municipality Permit',
            'issued_on' => today()->subYear(),
            'expires_on' => today()->subDay(),
        ]);

        $this->actingAs($this->superAdmin)
            ->get(route('dashboard'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('notifications.0.type', 'document_expired')
                ->where('notifications.0.severity', 'critical')
                ->where('notifications.0.title', 'Municipality Permit')
                ->where('notifications.0.days', -1)
                ->where('summary.documents.expired', 1)
            );
    });
});

test('adds up this month\'s rent of every property, without one paid ahead covering another', function () {
    $this->travelTo(now()->setDate(2026, 11, 15)->setTime(10, 0));
    $company = Company::factory()->create();
    $rentalAt = fn (float $rent) => RoomRental::factory()->create([
        'property_id' => Property::factory()->create(['company_id' => $company->id])->id,
        'monthly_rent' => $rent,
        'start_date' => '2026-11-01',
    ]);

    $rentalAt(1000)->recordPayment(['paid_on' => '2026-11-02', 'amount' => 2500, 'purpose' => 'rent', 'method' => 'cash']);
    $rentalAt(700)->recordPayment(['paid_on' => '2026-11-03', 'amount' => 200, 'purpose' => 'rent', 'method' => 'cash']);
    $rentalAt(300);

    $this->actingAs(User::factory()->create(['company_id' => $company->id]))
        ->get(route('dashboard'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('rent', ['estimated' => 2000, 'received' => 1200, 'pending' => 800, 'standard' => 2000, 'standardPaid' => 1200, 'propertiesPending' => 2])
        );
});

test('lists the cheques and contracts that need attention, the most urgent first, with what to do about each', function () {
    $this->travelTo(now()->setDate(2026, 11, 15)->setTime(10, 0));
    $company = Company::factory()->create();
    $property = Property::factory()->create(['company_id' => $company->id, 'ownership_type' => 'owned']);
    $contract = function (string $number, string $endDate, array $attributes = []) use ($company, $property) {
        $contract = Contract::factory()->active()->create([
            'client_id' => Client::factory()->create(['company_id' => $company->id])->id,
            'contract_number' => $number,
            'start_date' => '2025-06-01',
            'end_date' => $endDate,
            ...$attributes,
        ]);
        ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $property->id]);

        return $contract;
    };

    $running = $contract('CTR-RUNNING', '2027-06-30');
    $contract('CTR-PLAN', '2027-02-20');
    $contract('CTR-NOW', '2026-12-01');
    $contract('CTR-LEFT', '2026-09-30', ['status' => 'ended']);
    MaintenanceContract::factory()->create(['property_id' => $property->id, 'contract_number' => 'AMC-LAPSED', 'start_date' => '2025-08-01', 'end_date' => '2026-07-31']);

    $cheque = fn (Contract|HeadLease $agreement, int $sequence, string $date, string $status) => Cheque::factory()->forAgreement($agreement)
        ->create(['sequence' => $sequence, 'cheque_date' => $date, 'status' => $status, ...($status === 'bounced' ? ['bounced_on' => '2026-11-10'] : [])]);
    $cheque($running, 1, '2026-11-01', 'received');
    $cheque($running, 2, '2026-11-12', 'deposited');
    $cheque($running, 3, '2026-11-20', 'pending');
    $cheque($running, 4, '2026-11-28', 'received');
    $cheque($running, 5, '2026-12-20', 'pending');
    $cheque($running, 6, '2026-11-05', 'bounced');
    $cheque($running, 7, '2026-10-01', 'cleared');
    $cheque(HeadLease::factory()->create(['property_id' => $property->id, 'start_date' => '2026-01-01', 'end_date' => '2028-12-31']), 1, '2026-11-02', 'pending');

    $attention = fn (string $role) => $this->actingAs(User::factory()->create(['company_id' => $company->id, 'user_role_id' => UserRole::builtIn($role)->id]))
        ->get(route('dashboard'))
        ->assertOk()
        ->inertiaProps('attention');
    $forSuperAdmin = $attention(UserRole::SUPER_ADMIN);

    expect(collect($forSuperAdmin['cheques']['items'])->map(fn (array $item) => [$item['action'], $item['severity'], $item['days']])->all())->toBe([
        ['get_new_cheque', 'critical', -5],
        ['submit_to_bank', 'critical', -14],
        ['write_cheque', 'critical', -13],
        ['approve_when_cashed', 'critical', -3],
        ['collect_cheque', 'warning', 5],
        ['submit_to_bank', 'info', 13],
    ])
        ->and($forSuperAdmin['cheques']['counts'])->toBe(['critical' => 4, 'warning' => 1, 'info' => 1])
        ->and(collect($forSuperAdmin['contracts']['items'])->map(fn (array $item) => [$item['number'], $item['action'], $item['severity']])->all())->toBe([
            ['AMC-LAPSED', 'renew_now', 'critical'],
            ['CTR-NOW', 'renew_now', 'critical'],
            ['CTR-PLAN', 'plan_renewal', 'info'],
        ]);

    // A landlord's cheques are for super admins only.
    expect(collect($attention(UserRole::OFFICE_ADMIN)['cheques']['items'])->pluck('action'))->not->toContain('write_cheque');
});

test('summarises money collected and owed over the last six months', function () {
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(10, 0));
    $this->seed(DatabaseSeeder::class);

    $this->actingAs(User::where('email', 'omar.rahman@horizonfm.test')->sole())
        ->get(route('dashboard'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('finance.collectedThisMonth', 28175)
            ->where('finance.invoicedThisMonth', 52855)
            ->where('finance.outstanding', 39800)
            ->where('finance.overdue', ['count' => 4, 'amount' => 38100])
            ->has('finance.trend', 6)
            ->where('finance.trend.0', ['month' => '2026-05', 'invoiced' => 61900, 'collected' => 61900])
            ->where('finance.trend.3', ['month' => '2026-08', 'invoiced' => 69280, 'collected' => 83980])
            ->where('finance.trend.5', ['month' => '2026-10', 'invoiced' => 52855, 'collected' => 28175])
        );
});

test('breaks down invoices, payments, balances, stays and recent activity', function () {
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(10, 0));
    $this->seed(DatabaseSeeder::class);

    $this->actingAs(User::where('email', 'omar.rahman@horizonfm.test')->sole())
        ->get(route('dashboard'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('finance.invoiceStatus', ['paid' => 45, 'awaiting' => 1, 'partial' => 0, 'overdue' => 4])
            ->has('finance.paymentMethods', 4)
            ->where('finance.paymentMethods.0', ['method' => 'cheque', 'amount' => 138370])
            ->has('finance.topDebtors', 5)
            ->where('finance.topDebtors.0.name', 'FreshFold Laundry Services L.L.C.')
            ->where('finance.topDebtors.0.balance', 15120)
            ->where('finance.topDebtors.4.name', 'Daniel Okafor')
            ->where('finance.topDebtors.4.overdue', 0)
            ->has('occupancyTrend', 6)
            ->where('occupancyTrend.5', ['month' => '2026-10', 'staying' => 35])
            ->has('activity', 10)
            ->where('activity.0.type', 'payment')
            ->where('activity.0.status', 'pending')
            ->where('activity.1.type', 'invoice')
            ->where('activity', function ($activity) {
                $dates = collect($activity)->pluck('date');

                return $dates->every(fn (string $date) => $date <= '2026-10-17')
                    && $dates->all() === $dates->sortDesc()->values()->all();
            })
        );
});

test('the help page requires signing in', function () {
    $this->get(route('help'))->assertRedirect(route('login'));
});
