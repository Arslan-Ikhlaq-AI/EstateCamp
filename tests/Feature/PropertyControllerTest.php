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
use App\Models\PropertyType;
use App\Models\Room;
use App\Models\RoomRental;
use App\Models\Shop;
use App\Models\User;
use Database\Seeders\PortfolioSeeder;
use Inertia\Testing\AssertableInertia as Assert;

test('guests are redirected to the login page', function () {
    $this->get(route('properties.index'))->assertRedirect(route('login'));
});

test('users without a company see an empty list', function () {
    $this->actingAs(User::factory()->create())
        ->get(route('properties.index'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Properties/Index')
            ->where('company', null)
            ->missing('properties')
        );
});

describe('for the seeded demo company', function () {
    beforeEach(function () {
        $this->seed(PortfolioSeeder::class);
        letDemoRooms();

        $this->superAdmin = User::where('email', 'omar.rahman@horizonfm.test')->sole();
    });

    test('lists each property with its occupancy, rent and compliance', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('properties.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Properties/Index')
                ->where('company.currency', 'AED')
                ->where('properties.total', 2)
                ->where('properties.data.0.name', 'Al Quoz Worker Village')
                ->where('properties.data.0.typeSlug', 'worker_accommodation')
                ->where('properties.data.0.ownership', 'owned')
                ->where('properties.data.0.rooms', 5)
                ->where('properties.data.0.roomOccupancy', [
                    'total' => 5,
                    'occupied' => 3,
                    'available' => 1,
                    'outOfService' => 1,
                    'occupancyRate' => 75,
                ])
                ->where('properties.data.0.unitCounts', ['rooms' => 5, 'shops' => 4, 'apartments' => 2])
                ->where('properties.data.0.unitOccupancy', [
                    'total' => 11,
                    'occupied' => 6,
                    'available' => 4,
                    'outOfService' => 1,
                    'occupancyRate' => 60,
                ])
                ->where('properties.data.0.rentRoll', 9600)
                ->where('properties.data.0.compliance.documents', 3)
                ->where('properties.data.1.name', 'Jebel Ali Staff Residence')
                ->where('properties.data.1.leaseEndsOn', '2028-12-31')
                ->where('properties.data.1.rentRoll', 1500)
            );
    });

    test('summarises the whole portfolio whatever the filters', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('properties.index', ['ownership' => ['leased']]))
            ->assertInertia(fn (Assert $page) => $page
                ->where('properties.total', 1)
                ->where('summary.properties', 2)
                ->where('summary.active', 2)
                ->where('summary.owned', 1)
                ->where('summary.leased', 1)
                ->where('summary.rooms', 10)
                ->where('summary.shops', 6)
                ->where('summary.apartments', 7)
                ->where('summary.unitOccupancy', ['occupied' => 10, 'empty' => 13])
                ->where('summary.roomOccupancy.occupancyRate', 44.4)
                ->where('summary.rentRoll', 11100)
            );
    });

    test('shows every room, shop and apartment of a property by how full it is', function () {
        Shop::factory()->for(Property::where('code', 'HFM-AQZ-01')->sole())->create(['status' => 'inactive'])->delete();

        $this->actingAs($this->superAdmin)
            ->get(route('properties.show', Property::where('code', 'HFM-AQZ-01')->sole()))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Properties/Show')
                ->where('property.occupancy', [
                    'shops' => ['total' => 4, 'vacant' => 1, 'occupied' => 2, 'reserved' => 1, 'under_maintenance' => 0, 'inactive' => 0],
                    'apartments' => ['total' => 2, 'vacant' => 1, 'occupied' => 1, 'reserved' => 0, 'under_maintenance' => 0, 'inactive' => 0],
                ])
                ->where('property.roomOccupancy', ['total' => 5, 'occupied' => 3, 'available' => 1, 'outOfService' => 1, 'occupancyRate' => 75])
                ->where('landlord', null)
                ->where('leases', [])
                ->where('contracts', [])
            );
    });

    test('ignores other companies', function () {
        $otherProperty = Property::factory()->create(['name' => 'Al Quoz Rival Camp']);
        Room::factory()->for($otherProperty)->create();

        $this->actingAs($this->superAdmin)
            ->get(route('properties.index', ['search' => 'quoz']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('properties.total', 1)
                ->where('properties.data.0.code', 'HFM-AQZ-01')
                ->where('summary.properties', 2)
                ->where('facets.cities', [['value' => 'Dubai', 'count' => 1]])
            );

        expect(Company::count())->toBe(2);
    });

    test('searches names, codes, addresses and areas without regard to case', function (string $search, array $codes) {
        $this->actingAs($this->superAdmin)
            ->get(route('properties.index', ['search' => $search]))
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.search', $search)
                ->where('properties.data', fn ($properties) => collect($properties)->pluck('code')->all() === $codes)
            );
    })->with([
        'name' => ['WORKER village', ['HFM-AQZ-01']],
        'code' => ['hfm-jba', ['HFM-JBA-01']],
        'address' => ['17TH street', ['HFM-AQZ-01']],
        'area' => ['industrial area', ['HFM-AQZ-01', 'HFM-JBA-01']],
        'makani number' => ['1654038297', ['HFM-JBA-01']],
        'no match' => ['Sharjah', []],
        'SQL as plain text' => ["' or 1=1 --", []],
    ]);

    test('narrows the list by each filter', function (array $query, string $code) {
        $this->actingAs($this->superAdmin)
            ->get(route('properties.index', $query))
            ->assertInertia(fn (Assert $page) => $page
                ->where('properties.total', 1)
                ->where('properties.data.0.code', $code)
            );
    })->with([
        'type' => [['types' => ['staff_accommodation']], 'HFM-JBA-01'],
        'ownership' => [['ownership' => ['owned']], 'HFM-AQZ-01'],
        'type and ownership' => [['types' => ['worker_accommodation', 'staff_accommodation'], 'ownership' => ['leased']], 'HFM-JBA-01'],
    ]);

    test('filters by status and city', function () {
        Property::where('code', 'HFM-JBA-01')->update(['status' => 'under_maintenance', 'city' => 'Sharjah']);

        $this->actingAs($this->superAdmin)
            ->get(route('properties.index', ['status' => ['under_maintenance'], 'cities' => ['Sharjah']]))
            ->assertInertia(fn (Assert $page) => $page
                ->where('properties.total', 1)
                ->where('properties.data.0.code', 'HFM-JBA-01')
            );
    });

    test('counts each filter option against the other filters', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('properties.index', ['ownership' => ['leased']]))
            ->assertInertia(fn (Assert $page) => $page
                ->where('facets.types', [
                    ['value' => 'worker_accommodation', 'label' => 'Worker Accommodation', 'count' => 0],
                    ['value' => 'staff_accommodation', 'label' => 'Staff Accommodation', 'count' => 1],
                    ['value' => 'residential_building', 'label' => 'Residential Building', 'count' => 0],
                ])
                ->where('facets.ownership', [
                    ['value' => 'owned', 'count' => 1],
                    ['value' => 'leased', 'count' => 1],
                ])
                ->where('facets.status', [
                    ['value' => 'active', 'count' => 1],
                    ['value' => 'inactive', 'count' => 0],
                    ['value' => 'under_maintenance', 'count' => 0],
                ])
            );
    });

    test('still offers a retired property type that is in use', function () {
        PropertyType::where('slug', 'staff_accommodation')->update(['is_active' => false]);
        PropertyType::where('slug', 'residential_building')->update(['is_active' => false]);

        $this->actingAs($this->superAdmin)
            ->get(route('properties.index'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('facets.types', fn ($types) => collect($types)->pluck('value')->all() === [
                    'worker_accommodation',
                    'staff_accommodation',
                ])
            );
    });

    test('sorts by the chosen column and direction', function (string $sort, string $direction, array $codes) {
        $this->actingAs($this->superAdmin)
            ->get(route('properties.index', ['sort' => $sort, 'direction' => $direction]))
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.sort', $sort)
                ->where('filters.direction', $direction)
                ->where('properties.data', fn ($properties) => collect($properties)->pluck('code')->all() === $codes)
            );
    })->with([
        'name, descending' => ['name', 'desc', ['HFM-JBA-01', 'HFM-AQZ-01']],
        'occupancy, ascending' => ['occupancy', 'asc', ['HFM-JBA-01', 'HFM-AQZ-01']],
        'occupancy, descending' => ['occupancy', 'desc', ['HFM-AQZ-01', 'HFM-JBA-01']],
        'rent roll, descending' => ['rent_roll', 'desc', ['HFM-AQZ-01', 'HFM-JBA-01']],
        'lease end, leased first' => ['lease_end', 'desc', ['HFM-JBA-01', 'HFM-AQZ-01']],
    ]);

    test('sorts by occupancy across rooms, shops and apartments', function () {
        Shop::factory()
            ->count(20)
            ->for(Property::where('code', 'HFM-JBA-01')->sole())
            ->sequence(fn ($sequence) => ['shop_number' => 'X-'.($sequence->index + 1)])
            ->create(['status' => 'occupied']);

        $this->actingAs($this->superAdmin)
            ->get(route('properties.index', ['sort' => 'occupancy', 'direction' => 'desc']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('properties.data', fn ($properties) => collect($properties)->pluck('code')->all() === ['HFM-JBA-01', 'HFM-AQZ-01'])
            );
    });

    test('falls back to the defaults for unknown options', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('properties.index', [
                'sort' => 'password',
                'direction' => 'sideways',
                'perPage' => 999,
                'status' => ['deleted'],
                'ownership' => 'leased',
            ]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.sort', 'name')
                ->where('filters.direction', 'asc')
                ->where('filters.perPage', 10)
                ->where('filters.status', [])
                ->where('filters.ownership', ['leased'])
                ->where('properties.total', 1)
            );
    });

    test('splits long lists into pages', function () {
        Property::factory()
            ->count(9)
            ->for($this->superAdmin->company)
            ->create(['name' => 'Zabeel Overflow Camp']);

        $this->actingAs($this->superAdmin)
            ->get(route('properties.index', ['page' => 2]))
            ->assertInertia(fn (Assert $page) => $page
                ->where('properties.total', 11)
                ->where('properties.current_page', 2)
                ->where('properties.last_page', 2)
                ->has('properties.data', 1)
            );
    });
});

test('shows each property\'s rent due, received and pending this month beside its standard rent', function () {
    $this->travelTo(now()->setDate(2026, 11, 15)->setTime(10, 0));
    $company = Company::factory()->create();
    $property = Property::factory()->create(['company_id' => $company->id]);
    $contract = fn (array $attributes = []) => Contract::factory()->active()->create([
        'client_id' => Client::factory()->create(['company_id' => $company->id]),
        ...$attributes,
    ]);

    $dates = ['start_date' => '2026-06-01', 'end_date' => '2027-05-31'];
    $contractPaidBy = function (int $monthlyRate, array $cheques) use ($contract, $property, $dates) {
        $agreement = $contract($dates);
        ContractLine::factory()->create(['contract_id' => $agreement->id, 'property_id' => $property->id, 'monthly_rate' => $monthlyRate, 'vat_rate' => 0, ...$dates]);

        foreach ($cheques as $index => $cheque) {
            Cheque::factory()->forAgreement($agreement)->create(['sequence' => $index + 1, ...$cheque]);
        }
    };

    // Six months paid at once in June: nothing is due in November, whose standard rent is already paid.
    $contractPaidBy(3000, [
        ['cheque_date' => '2026-06-01', 'period_start' => '2026-06-01', 'period_end' => '2026-11-30', 'amount' => 18000, 'status' => 'cleared', 'cleared_on' => '2026-06-02'],
        ['cheque_date' => '2026-12-01', 'period_start' => '2026-12-01', 'period_end' => '2027-05-31', 'amount' => 18000],
    ]);
    // Three months due in November and not cashed yet, and one cancelled.
    $contractPaidBy(500, [
        ['cheque_date' => '2026-11-10', 'period_start' => '2026-11-01', 'period_end' => '2027-01-31', 'amount' => 1500],
        ['cheque_date' => '2026-11-10', 'period_start' => '2026-11-01', 'period_end' => '2027-01-31', 'amount' => 900, 'status' => 'cancelled'],
    ]);
    // Drafts and contracts terminated before the month charge nothing this month.
    ContractLine::factory()->create(['contract_id' => $contract(['status' => 'draft'])->id, 'property_id' => $property->id, 'monthly_rate' => 900]);
    ContractLine::factory()->create([
        'contract_id' => $contract(['status' => 'terminated', 'terminated_on' => '2026-10-20'])->id,
        'property_id' => $property->id,
        'monthly_rate' => 800,
    ]);

    $rental = RoomRental::factory()->create(['property_id' => $property->id, 'monthly_rent' => 1000, 'start_date' => '2026-10-01']);
    $rental->recordPayment(['paid_on' => '2026-10-01', 'amount' => 1000, 'purpose' => 'rent', 'method' => 'cash']);
    $rental->recordPayment(['paid_on' => '2026-11-02', 'amount' => 600, 'purpose' => 'rent', 'method' => 'cash']);
    RoomRental::factory()->create(['property_id' => $property->id, 'monthly_rent' => 700, 'status' => 'ended', 'moved_out_on' => '2026-10-01']);

    $this->actingAs(User::factory()->create(['company_id' => $company->id]))
        ->get(route('properties.index'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('properties.data.0.rentThisMonth', ['estimated' => 2500, 'received' => 600, 'pending' => 1900, 'standard' => 4500, 'standardPaid' => 3600])
        );
});

test('counts a month of rent once however it was paid, in the calendar month it begins in', function (string $today, int $expected) {
    $this->travelTo("{$today} 10:00");
    $company = Company::factory()->create();
    $property = Property::factory()->create(['company_id' => $company->id]);
    $client = Client::factory()->create(['company_id' => $company->id]);
    $rent = function (string $from, string $to, int $monthlyRate) use ($client, $property) {
        $dates = ['start_date' => $from, 'end_date' => $to];
        $contract = Contract::factory()->active()->create(['client_id' => $client->id, ...$dates]);
        ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $property->id, 'monthly_rate' => $monthlyRate, 'vat_rate' => 0, ...$dates]);
    };

    // Five months, from the middle of January to the middle of June.
    $rent('2026-01-15', '2026-06-14', 1000);
    // Renewed in the middle of February.
    $rent('2025-02-15', '2026-02-14', 300);
    $rent('2026-02-15', '2027-02-14', 300);

    $this->actingAs(User::factory()->create(['company_id' => $company->id]))
        ->get(route('dashboard'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where('rent.standard', $expected));
})->with([
    'first month' => ['2026-01-20', 1300],
    'month of the renewal' => ['2026-02-20', 1300],
    'last month of rent' => ['2026-05-20', 1300],
    'days left over from the last month' => ['2026-06-10', 300],
]);

test('flags a property whose lease, contracts, maintenance contracts or documents ended without a renewal', function () {
    $this->travelTo(now()->setDate(2026, 11, 15)->setTime(10, 0));
    $company = Company::factory()->create();
    $leased = ['company_id' => $company->id, 'ownership_type' => 'leased', 'lease_start_date' => '2025-11-01', 'lease_end_date' => '2026-10-31'];
    $lapsed = Property::factory()->create(['name' => 'A Lapsed', ...$leased]);
    $renewed = Property::factory()->create(['name' => 'B Renewed', ...$leased]);

    HeadLease::factory()->create(['property_id' => $lapsed->id, 'lease_number' => 'HL-OLD', 'start_date' => '2025-11-01', 'end_date' => '2026-10-31']);
    HeadLease::factory()->create(['property_id' => $renewed->id, 'start_date' => '2025-11-01', 'end_date' => '2026-10-31', 'status' => 'expired']);
    // A renewal still in draft counts as renewed.
    HeadLease::factory()->create(['property_id' => $renewed->id, 'start_date' => '2026-11-01', 'end_date' => '2027-10-31', 'status' => 'draft']);

    $clients = collect(['Xenon Trading', 'Yara Foods', 'Zenith Labour', 'Wadi Builders'])
        ->mapWithKeys(fn (string $name) => [$name => Client::factory()->create(['company_id' => $company->id, 'name' => $name])]);
    $contract = function (string $client, array $attributes) use ($clients, $lapsed) {
        $contract = Contract::factory()->active()->create(['client_id' => $clients[$client]->id, ...$attributes]);
        ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $lapsed->id]);
    };
    $contract('Xenon Trading', ['contract_number' => 'CTR-X', 'status' => 'ended', 'start_date' => '2025-11-01', 'end_date' => '2026-10-31']);
    $contract('Yara Foods', ['contract_number' => 'CTR-Y1', 'status' => 'ended', 'start_date' => '2025-11-01', 'end_date' => '2026-10-31']);
    $contract('Yara Foods', ['contract_number' => 'CTR-Y2', 'status' => 'draft', 'start_date' => '2026-11-01', 'end_date' => '2027-10-31']);
    $contract('Zenith Labour', ['contract_number' => 'CTR-Z', 'status' => 'terminated', 'terminated_on' => '2026-06-30', 'start_date' => '2025-11-01', 'end_date' => '2026-10-31']);
    $contract('Wadi Builders', ['contract_number' => 'CTR-W', 'start_date' => '2025-12-11', 'end_date' => '2026-12-10']);

    $maintenance = fn (array $attributes) => MaintenanceContract::factory()->create(['property_id' => $lapsed->id, ...$attributes]);
    $maintenance(['contract_number' => 'AMC-FIRE', 'service' => 'fire_safety', 'start_date' => '2025-11-02', 'end_date' => '2026-11-01']);
    $maintenance(['service' => 'lifts', 'start_date' => '2025-01-01', 'end_date' => '2025-12-31']);
    $maintenance(['service' => 'lifts', 'start_date' => '2026-01-01', 'end_date' => '2027-12-31']);
    $maintenance(['service' => 'garbage', 'start_date' => '2025-10-02', 'end_date' => '2026-10-01', 'status' => 'cancelled']);

    $document = fn (array $attributes) => PropertyDocument::factory()->create(['property_id' => $lapsed->id, 'issued_on' => '2025-01-01', ...$attributes]);
    $document(['title' => 'Trade licence', 'document_type' => 'trade_license', 'expires_on' => '2026-11-01']);
    $document(['title' => 'Insurance', 'document_type' => 'insurance_policy', 'expires_on' => '2026-12-01']);
    $document(['title' => 'Title deed', 'document_type' => 'title_deed', 'expires_on' => '2027-06-01']);

    $this->actingAs(User::factory()->create(['company_id' => $company->id]))
        ->get(route('properties.index'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('properties.data.0.name', 'A Lapsed')
            ->where('properties.data.0.compliance', [
                'overdue' => [
                    ['kind' => 'lease', 'name' => 'HL-OLD', 'date' => '2026-10-31'],
                    ['kind' => 'contract', 'name' => 'CTR-X', 'client' => 'Xenon Trading', 'date' => '2026-10-31'],
                    ['kind' => 'amc', 'name' => 'AMC-FIRE', 'service' => 'fire_safety', 'date' => '2026-11-01'],
                    ['kind' => 'document', 'name' => 'Trade licence', 'type' => 'trade_license', 'date' => '2026-11-01'],
                ],
                'expiring' => [
                    ['kind' => 'document', 'name' => 'Insurance', 'type' => 'insurance_policy', 'date' => '2026-12-01'],
                    ['kind' => 'contract', 'name' => 'CTR-W', 'client' => 'Wadi Builders', 'date' => '2026-12-10'],
                ],
                'documents' => 3,
            ])
            ->where('properties.data.1.compliance', ['overdue' => [], 'expiring' => [], 'documents' => 0])
        );
});
