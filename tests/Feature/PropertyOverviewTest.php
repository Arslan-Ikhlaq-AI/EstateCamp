<?php

use App\Models\Cheque;
use App\Models\Contract;
use App\Models\Property;
use App\Models\User;
use App\Models\UserRole;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\PropertySeeder;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(10, 0));
    $this->seed(DatabaseSeeder::class);

    $this->superAdmin = User::where('email', 'omar.rahman@horizonfm.test')->sole();
    $this->alQuoz = Property::where('code', PropertySeeder::AL_QUOZ)->sole();
    $this->jebelAli = Property::where('code', PropertySeeder::JEBEL_ALI)->sole();
});

test('shows this month’s rent, who rents here and the landlord rent it has to cover', function () {
    $this->actingAs($this->superAdmin)
        ->get(route('properties.show', $this->jebelAli))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Properties/Show')
            ->where('rent.standard', 26680)
            ->where('rent.contracts', 25180)
            ->where('rent.shortTerm', 1500)
            ->where('rent.landlord', 65000)
            ->where('tenancy.clients', 6)
            ->where('tenancy.companies', 3)
            ->where('tenancy.individuals', 3)
            ->where('tenancy.contracts.active', 5)
            ->where('tenancy.contracts.draft', 1)
            ->where('tenancy.rentals', 1)
            ->where('tenancy.people', 9)
            ->where('tenancy.places', 7)
            ->has('rentals', 1)
            ->where('rentals.0.number', 'RNT-2026-0002')
            ->where('rentals.0.standing.standing', 'overdue')
        );
});

test('shows an owned property without landlord rent or a head lease', function () {
    $this->actingAs($this->superAdmin)
        ->get(route('properties.show', $this->alQuoz))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('rent.landlord', null)
            ->has('leases', 0)
            ->where('tenancy.clients', 5)
            ->where('tenancy.contracts.active', 4)
            ->has('rentals', 0)
        );
});

test('shows every head lease, the running one first, with what is paid and every cheque to the landlord', function () {
    $this->actingAs($this->superAdmin)
        ->get(route('properties.show', $this->jebelAli))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->has('leases', 2)
            ->where('property.lease.number', 'HL-2026-0001')
            ->where('leases.0.number', 'HL-2026-0001')
            ->where('leases.0.paid', 780000)
            ->where('leases.0.outstanding', 1560000)
            ->where('leases.0.overdue', 0)
            ->where('leases.0.nextPayment', ['dueDate' => '2027-01-01', 'amount' => 195000])
            ->where('leases.0.deposit.deposit_method', 'cheque')
            ->has('leases.0.cheques', 12)
            ->where('leases.0.cheques', fn ($cheques) => $cheques->pluck('chequeDate')->first() === '2026-01-01'
                && $cheques->pluck('chequeDate')->last() === '2028-10-01'
                && $cheques->where('status', 'cleared')->count() === 4)
            ->where('leases.1.number', 'HL-2025-0001')
            ->where('leases.1.status', 'expired')
            ->where('leases.1.paid', 720000)
            ->where('leases.1.outstanding', 0)
            ->has('leases.1.cheques', 4)
            ->where('chequeStatuses', fn ($statuses) => $statuses->isNotEmpty())
        );
});

test('shows each client contract with every one of its cheques, and their stages across the contracts', function () {
    $this->actingAs($this->superAdmin)
        ->get(route('properties.show', $this->jebelAli))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('contractCheques.stages.pending', ['count' => 34, 'amount' => 260160])
            ->where('contractCheques.stages.received', ['count' => 41, 'amount' => 198120])
            ->where('contractCheques.stages.cleared', ['count' => 23, 'amount' => 168840])
            ->where('contractCheques.overdue', ['count' => 2, 'amount' => 7580])
            ->has('contracts', 6)
            ->where('contracts.0.number', 'CTR-2026-0009')
            ->has('contracts.0.cheques', 24)
            ->where('contracts.0.chequeSummary.overdue', ['count' => 1, 'amount' => 5880])
            ->where('contracts', fn ($contracts) => $contracts->sum(fn (array $contract) => count($contract['cheques'])) === 98
                && $contracts->every(fn (array $contract) => collect($contract['cheques'])->every(fn (array $cheque) => $cheque['agreement'] === ['type' => 'contract', 'id' => $contract['id'], 'number' => $contract['number']])))
        );
});

test('cashes a client cheque from the property page and comes back to it', function () {
    $cheque = Cheque::query()
        ->where('status', 'received')
        ->whereHasMorph('chequeable', Contract::class, fn ($contract) => $contract->whereHas('lines', fn ($lines) => $lines->where('property_id', $this->jebelAli->id)))
        ->orderBy('cheque_date')
        ->firstOrFail();
    $cheque->deposit(today());

    $this->actingAs($this->superAdmin)
        ->from(route('properties.show', $this->jebelAli))
        ->post(route('cheques.settle', $cheque), ['date' => '2026-10-17'])
        ->assertRedirect(route('properties.show', $this->jebelAli));

    expect($cheque->refresh()->status)->toBe('cleared');

    $this->actingAs($this->superAdmin)
        ->get(route('properties.show', $this->jebelAli))
        ->assertInertia(fn (Assert $page) => $page
            ->where('contractCheques.stages.received.count', 40)
            ->where('contractCheques.stages.cleared.count', 24)
            ->where('contracts', fn ($contracts) => collect($contracts->firstWhere('id', $cheque->chequeable_id)['cheques'])->firstWhere('id', $cheque->id)['status'] === 'cleared')
        );
});

test('shows the money in and out over the last twelve months', function () {
    $this->actingAs($this->superAdmin)
        ->get(route('properties.show', $this->jebelAli))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('money.from', '2025-11-01')
            ->where('money.to', '2026-10-31')
            ->has('money.months', 12)
            ->where('money.months.0.month', '2025-11')
            ->where('money.months.11', ['month' => '2026-10', 'income' => 5300, 'expenses' => 195180])
            // Bank transfers no admin has found in the account yet are not income.
            ->where('money.income', ['contract_rent' => 168840, 'short_term' => 7500, 'property_income' => 0])
            ->where('money.expenses', ['landlord' => 780000, 'contracts' => 0, 'bills' => 2580, 'utilities' => 0, 'others' => 0])
            ->where('money.months', fn ($months) => $months->sum('income') === 176340 && $months->sum('expenses') === 782580)
        );
});

test('shows the repairs and the running maintenance contracts in sidebar order', function () {
    $this->actingAs($this->superAdmin)
        ->get(route('properties.show', $this->jebelAli))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('upkeep.jobs', ['open' => 1, 'inProgress' => 0, 'fixedThisYear' => 2])
            ->where('upkeep.contracts', fn ($contracts) => $contracts->pluck('service')->all() === ['fire_safety', 'lifts', 'air_conditioning', 'water_tanks'])
            ->where('upkeep.contracts.0.state', 'expiring')
        );
});

test('leaves out the money, cheques, rentals and upkeep of pages the user may not open', function () {
    $viewer = User::factory()->create([
        'company_id' => $this->superAdmin->company_id,
        'user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id,
        'permissions' => ['properties.view'],
    ]);

    $this->actingAs($viewer)
        ->get(route('properties.show', $this->jebelAli))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('rent.standard', 26680)
            ->where('tenancy.clients', 6)
            ->where('leases.0.number', 'HL-2026-0001')
            ->where('leases.0.cheques', null)
            ->missing('leases.0.paid')
            ->where('contracts.0.cheques', null)
            ->where('contractCheques', null)
            ->where('chequeStatuses', [])
            ->where('money', null)
            ->where('upkeep', null)
            ->has('rentals', 0)
        );
});
