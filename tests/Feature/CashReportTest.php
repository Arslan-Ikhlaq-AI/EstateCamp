<?php

use App\Models\Client;
use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\OtherPayment;
use App\Models\Payment;
use App\Models\Property;
use App\Models\RoomRental;
use App\Models\User;
use App\Models\UserRole;
use Illuminate\Testing\TestResponse;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(10, 0));

    $this->company = Company::factory()->create();
    $this->user = User::factory()->create(['company_id' => $this->company->id]);
    $this->camp = Property::factory()->create(['company_id' => $this->company->id, 'name' => 'Al Quoz Camp']);
    $this->residence = Property::factory()->create(['company_id' => $this->company->id, 'name' => 'Jebel Ali Residence']);

    // One contract renting in both: three quarters of its rent at the camp, a quarter at the residence.
    $this->client = Client::factory()->create(['company_id' => $this->company->id, 'name' => 'Gulf Builders']);
    $this->contract = Contract::factory()->active()->create(['client_id' => $this->client->id]);
    ContractLine::factory()->create(['contract_id' => $this->contract->id, 'property_id' => $this->camp->id, 'monthly_rate' => 3000]);
    ContractLine::factory()->create(['contract_id' => $this->contract->id, 'property_id' => $this->residence->id, 'monthly_rate' => 1000]);

    $this->clientPays = function (float $amount, string $on, string $method = 'cash'): void {
        $payment = new Payment(['received_on' => $on, 'amount' => $amount, 'method' => $method, 'status' => 'cleared']);
        $payment->forceFill([
            'company_id' => $this->company->id,
            'client_id' => $this->client->id,
            'contract_id' => $this->contract->id,
            'payment_number' => Payment::nextNumber($this->company->id, $payment->received_on),
        ])->save();
    };

    $tenant = Client::factory()->create(['company_id' => $this->company->id, 'name' => 'Ravi Kumar']);
    $this->rental = RoomRental::factory()->create(['property_id' => $this->camp->id, 'client_id' => $tenant->id]);

    ($this->clientPays)(2000, '2026-10-05');
    ($this->clientPays)(9000, '2026-10-06', 'bank_transfer');
    ($this->clientPays)(400, '2026-09-10');
    $this->rental->recordPayment(['paid_on' => '2026-10-08', 'amount' => 500, 'purpose' => 'rent', 'method' => 'cash']);
    OtherPayment::factory()->paid()->create(['property_id' => $this->residence->id, 'amount' => 150, 'payment_date' => '2026-10-09', 'method' => 'cash', 'paid_to' => 'Corner Shop']);

    $this->report = fn (array $query = []): TestResponse => $this->actingAs($this->user)->get(route('reports.cash', $query))->assertOk();
    $this->amounts = fn (array $query): array => collect(($this->report)($query)->viewData('page')['props']['rows']['data'])->pluck('amount')->map(fn ($amount) => (float) $amount)->all();
});

test('lists this month’s cash payments of every property, and nothing paid another way', function () {
    ($this->report)()->assertInertia(fn (Assert $page) => $page
        ->component('Reports/Cash')
        ->where('period.name', 'this_month')
        ->where('totals', ['in' => ['count' => 2, 'amount' => 2500], 'out' => ['count' => 1, 'amount' => 150]])
        ->where('rows.total', 3)
        ->where('rows.data.0.party', 'Corner Shop')
        ->where('rows.data.0.properties', ['Jebel Ali Residence'])
        ->where('rows.data.1.party', 'Ravi Kumar')
        ->where('rows.data.1.properties', ['Al Quoz Camp'])
        ->where('rows.data.2.party', 'Gulf Builders')
        ->where('rows.data.2.properties', ['Al Quoz Camp', 'Jebel Ali Residence'])
    );
});

test('narrows by dates, amount, direction, kind and name', function (array $query, array $amounts) {
    expect(($this->amounts)($query))->toBe($amounts);
})->with([
    'a range of days' => [['period' => '2026-09-01..2026-10-05'], [2000.0, 400.0]],
    'one day' => [['period' => '2026-10-08..2026-10-08'], [500.0]],
    'at least, the amount itself included' => [['min' => '500'], [500.0, 2000.0]],
    'at most, the amount itself included' => [['max' => '500'], [150.0, 500.0]],
    'between two amounts' => [['min' => '200', 'max' => '1999.99'], [500.0]],
    'an amount that is no number' => [['min' => 'lots'], [150.0, 500.0, 2000.0]],
    'paid out' => [['flow' => 'out'], [150.0]],
    'a kind' => [['category' => ['client_payment']], [2000.0]],
    'a name' => [['search' => 'ravi'], [500.0]],
    'highest first' => [['sort' => 'amount'], [2000.0, 500.0, 150.0]],
]);

test('keeps to one property, with its part of a shared contract’s payment', function () {
    ($this->report)(['property' => $this->camp->id])->assertInertia(fn (Assert $page) => $page
        ->where('filters.property', (string) $this->camp->id)
        ->where('totals.in', ['count' => 2, 'amount' => 2000])
        ->where('totals.out.count', 0)
    );

    // The amount asked for is compared with the property's part, as it is shown.
    expect(($this->amounts)(['property' => $this->camp->id, 'min' => '1500']))->toBe([1500.0])
        ->and(($this->amounts)(['property' => $this->camp->id, 'min' => '1501']))->toBe([]);
});

test('adds up what each person paid, keeping two clients of one name apart', function () {
    $namesake = Client::factory()->create(['company_id' => $this->company->id, 'name' => 'Ravi Kumar']);
    RoomRental::factory()->create(['property_id' => $this->camp->id, 'client_id' => $namesake->id])
        ->recordPayment(['paid_on' => '2026-10-10', 'amount' => 80, 'purpose' => 'rent', 'method' => 'cash']);

    ($this->report)(['view' => 'people', 'sort' => 'amount', 'period' => 'all'])->assertInertia(fn (Assert $page) => $page
        ->where('rows.total', 4)
        ->where('rows.data.0', ['key' => "{$this->client->id}-Gulf Builders", 'clientId' => $this->client->id, 'party' => 'Gulf Builders', 'payments' => 2, 'lastDate' => '2026-10-05', 'received' => 2400, 'paidOut' => 0])
        ->where('rows.data.1.received', 500)
        ->where('rows.data.2.paidOut', 150)
        ->where('rows.data.3.clientId', $namesake->id)
    );
});

test('downloads everything the filters leave, not only the page on screen', function () {
    foreach (range(1, 12) as $day) {
        ($this->clientPays)(10, sprintf('2026-08-%02d', $day));
    }

    $this->actingAs($this->user)
        ->getJson(route('reports.cash.download', ['period' => '2026-08', 'max' => '10']))
        ->assertOk()
        ->assertJsonCount(12, 'payments')
        ->assertJsonCount(1, 'people')
        ->assertJsonPath('totals.in', ['count' => 12, 'amount' => 120])
        ->assertJsonPath('payments.0.date', '2026-08-12');
});

test('shows no other company’s cash, and is not for those limited to some camps', function () {
    $this->actingAs(User::factory()->create(['company_id' => Company::factory()->create()->id]))
        ->get(route('reports.cash', ['period' => 'all', 'property' => $this->camp->id]))
        ->assertInertia(fn (Assert $page) => $page->where('filters.property', '')->where('rows.total', 0));

    $boss = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id]);
    $boss->forceFill(['permissions' => ['report_cash.view']])->save();

    $this->actingAs($boss->fresh())->get(route('reports.cash'))->assertForbidden();
    $this->actingAs($boss->fresh())->get(route('reports.cash.download'))->assertForbidden();
});
