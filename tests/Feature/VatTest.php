<?php

use App\Models\Apartment;
use App\Models\Client;
use App\Models\Commission;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\HeadLease;
use App\Models\Landlord;
use App\Models\OtherPayment;
use App\Models\Property;
use App\Models\PropertyIncome;
use App\Models\Room;
use App\Models\RoomRental;
use App\Models\User;
use App\Models\VatEntry;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(10, 0));

    $this->property = Property::factory()->create(['name' => 'Al Quoz Camp']);
    $this->user = User::factory()->create(['company_id' => $this->property->company_id]);
    $this->client = Client::factory()->create(['company_id' => $this->property->company_id, 'name' => 'Gulf Builders']);
    $this->apartment = Apartment::factory()->create(['property_id' => $this->property->id]);

    // Two years from October 2026 at 4,000 a month: 48,000 a year.
    $this->contractInput = fn (array $overrides = []): array => [
        'client_mode' => 'existing', 'client_id' => $this->client->id,
        'start_date' => '2026-10-01', 'end_date' => '2028-09-30', 'payments_per_year' => 12, 'payment_terms_days' => 7,
        'monthly_rent' => 4000, 'people_count' => 2,
        'lines' => [['unit_type' => 'apartment', 'property_id' => $this->property->id, 'apartment_id' => $this->apartment->id]],
        ...$overrides,
    ];
    $this->incomeInput = fn (array $overrides = []): array => [
        'property_id' => $this->property->id, 'type' => PropertyIncome::TYPES[0], 'title' => 'Parking', 'amount' => 10000,
        'received_on' => '2026-10-10', 'method' => 'cash', ...$overrides,
    ];
    $this->leaseInput = fn (array $overrides = []): array => [
        'property_id' => $this->property->id,
        'landlord_id' => Landlord::factory()->create(['company_id' => $this->property->company_id, 'name' => 'Al Habtoor'])->id,
        'start_date' => '2026-09-01', 'end_date' => '2027-08-31', 'annual_rent' => 100000, 'payments_per_year' => 4, 'status' => 'draft',
        ...$overrides,
    ];
    $this->rows = fn (VatEntry ...$entries): array => array_map(
        fn (VatEntry $entry) => [$entry->year_number, $entry->period_start->toDateString(), (float) $entry->base_amount, (float) $entry->amount, $entry->settled_on?->toDateString()],
        $entries,
    );
    $this->props = fn (string $name, array $query = []): array => $this->actingAs($this->user)->get(route($name, $query))->assertOk()->viewData('page')['props'];
});

test('a contract keeps a percentage of VAT for each of its years', function () {
    $this->actingAs($this->user)
        ->post(route('contracts.store'), ($this->contractInput)(['vat_type' => 'percentage', 'vat_percentage' => 5, 'vat_years' => [['settled_on' => '2026-10-05'], ['settled_on' => null]]]))
        ->assertSessionHasNoErrors();

    $contract = Contract::query()->sole();
    expect(($this->rows)(...$contract->vatEntries()->orderBy('year_number')->get()))->toBe([
        [1, '2026-10-01', 48000.0, 2400.0, '2026-10-05'],
        [2, '2027-10-01', 48000.0, 2400.0, null],
    ]);

    // A higher rent raises the year still to come and leaves what was already received.
    $this->actingAs($this->user)
        ->put(route('contracts.update', $contract), ($this->contractInput)(['monthly_rent' => 5000, 'lines' => [[...($this->contractInput)()['lines'][0], 'id' => $contract->lines()->sole()->id]]]))
        ->assertSessionHasNoErrors();
    $contract->refresh()->refreshVat();

    expect($contract->vatEntries()->orderBy('year_number')->pluck('amount')->map(floatval(...))->all())->toBe([2400.0, 3000.0]);

    // Once it is terminated, the years after it have no VAT.
    $contract->terminate(now());

    expect($contract->vatEntries()->count())->toBe(1);
});

test('a contract takes an exact VAT amount for each year, never more than the rent', function () {
    $input = fn (array $amounts): array => ($this->contractInput)(['vat_type' => 'amount', 'vat_years' => array_map(fn (mixed $amount) => ['amount' => $amount], $amounts)]);

    $this->actingAs($this->user)->post(route('contracts.store'), $input([50000, 100]))->assertSessionHasErrors('vat_years.0.amount');
    $this->actingAs($this->user)->post(route('contracts.store'), $input([null, null]))->assertSessionHasErrors('vat_type');
    expect(Contract::query()->count())->toBe(0);

    $this->actingAs($this->user)->post(route('contracts.store'), $input([2000, 2500]))->assertSessionHasNoErrors();
    expect(VatEntry::query()->orderBy('year_number')->pluck('amount')->map(floatval(...))->all())->toBe([2000.0, 2500.0]);

    $this->actingAs($this->user)
        ->put(route('contracts.update', Contract::query()->sole()), ($this->contractInput)(['vat_type' => 'none']))
        ->assertSessionHasNoErrors();
    expect(VatEntry::query()->count())->toBe(0);
});

test('VAT is optional on income and follows its date, amount and cancelling', function () {
    $this->actingAs($this->user)->post(route('property-incomes.store'), ($this->incomeInput)())->assertSessionHasNoErrors();
    expect(VatEntry::query()->count())->toBe(0);

    $income = PropertyIncome::query()->sole();
    $this->actingAs($this->user)
        ->put(route('property-incomes.update', $income), ($this->incomeInput)(['vat_type' => 'percentage', 'vat_percentage' => 5]))
        ->assertSessionHasNoErrors();
    $entry = VatEntry::query()->sole();
    expect(($this->rows)($entry))->toBe([[1, '2026-10-10', 10000.0, 500.0, '2026-10-10']])
        ->and($entry->direction)->toBe('in');

    $income->refresh()->forceFill(['amount' => 20000, 'received_on' => '2026-10-12'])->save();
    expect(($this->rows)($entry->refresh()))->toBe([[1, '2026-10-12', 20000.0, 1000.0, '2026-10-12']]);

    $income->cancel();
    expect(VatEntry::query()->counted()->count())->toBe(0);
});

test('a short-term rental adds a year of VAT when one begins', function () {
    $rental = RoomRental::factory()->create(['property_id' => $this->property->id, 'client_id' => $this->client->id, 'monthly_rent' => 1000, 'start_date' => '2026-01-10']);
    $rental->syncVat(['basis' => 'percentage', 'rate' => 5]);
    expect(($this->rows)(...$rental->vatEntries()->get()))->toBe([[1, '2026-01-10', 12000.0, 600.0, null]]);

    $this->travelTo(now()->setDate(2027, 2, 1));
    $this->artisan('vat:refresh')->assertSuccessful();

    expect($rental->vatEntries()->orderBy('year_number')->pluck('amount')->map(floatval(...))->all())->toBe([600.0, 600.0]);
});

test('VAT charged on top of a short-term rent still adds to what is owed', function () {
    $room = Room::factory()->create(['property_id' => $this->property->id]);
    $input = [
        'client_mode' => 'existing', 'client_id' => $this->client->id, 'property_id' => $this->property->id, 'room_ids' => [$room->id],
        'start_date' => '2026-10-01', 'monthly_rent' => 2000, 'people_count' => 1, 'first_payment' => 'later', 'vat_rate' => 5,
    ];
    $this->actingAs($this->user)->post(route('rentals.store'), [...$input, 'vat_type' => 'on_top'])->assertSessionHasNoErrors();
    $rental = RoomRental::query()->sole();

    expect((float) $rental->vat_rate)->toBe(5.0)
        ->and($rental->vatDetails())->toMatchArray(['basis' => 'on_top', 'total' => 1200.0]);

    // VAT that is part of the rent does not.
    $this->actingAs($this->user)->put(route('rentals.update', $rental), [...$input, 'vat_type' => 'percentage', 'vat_percentage' => 5])->assertSessionHasNoErrors();

    expect((float) $rental->refresh()->vat_rate)->toBe(0.0)
        ->and($rental->vatDetails())->toMatchArray(['basis' => 'percentage', 'total' => 1200.0]);
});

test('VAT on a landlord contract goes out, and counts once it is no longer a draft', function () {
    $this->actingAs($this->user)
        ->post(route('head-leases.store'), ($this->leaseInput)(['vat_type' => 'amount', 'vat_years' => [['amount' => 5000, 'settled_on' => '2026-09-02']]]))
        ->assertSessionHasNoErrors();
    $entry = VatEntry::query()->sole();

    expect($entry->direction)->toBe('out')
        ->and($entry->is_counted)->toBeFalse();

    HeadLease::query()->sole()->update(['status' => 'active']);

    expect($entry->refresh()->is_counted)->toBeTrue();
});

test('a renewal keeps the VAT terms with nothing received or paid yet', function () {
    $contract = Contract::factory()->active()->create(['client_id' => $this->client->id]);
    ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $this->property->id, 'monthly_rate' => 1000]);
    $contract->syncVat(['basis' => 'percentage', 'rate' => 5, 'years' => [['settled_on' => '2026-01-02']]]);

    expect(($this->rows)(...$contract->startRenewal()->vatEntries()->get()))->toBe([[1, '2027-01-01', 12000.0, 600.0, null]]);

    $lease = HeadLease::factory()->create(['property_id' => $this->property->id, 'annual_rent' => 100000]);
    $lease->syncVat(['basis' => 'amount', 'years' => [['amount' => 300, 'settled_on' => '2026-01-05']]]);

    expect(($this->props)('head-leases.create', ['renew' => $lease->id])['prefill']['vat'])->toMatchArray(['basis' => 'amount', 'years' => [['amount' => 300, 'settledOn' => null]]]);
});

test('the VAT list filters money in and out, and a year is marked received', function () {
    $contract = Contract::factory()->active()->create(['client_id' => $this->client->id]);
    ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $this->property->id, 'monthly_rate' => 1000]);
    $contract->syncVat(['basis' => 'percentage', 'rate' => 5]);
    $lease = HeadLease::factory()->create(['property_id' => $this->property->id, 'annual_rent' => 100000]);
    $lease->syncVat(['basis' => 'amount', 'years' => [['amount' => 300, 'settled_on' => '2026-01-05']]]);

    $all = ($this->props)('vat.index');
    expect($all['summary'])->toEqual(['in' => 0, 'out' => 300, 'net' => -300, 'inToCome' => 600, 'outToCome' => 0])
        ->and($all['entries']['data'])->toHaveCount(2);

    $in = ($this->props)('vat.index', ['direction' => ['in'], 'search' => 'gulf']);
    expect(array_column($in['entries']['data'], 'party'))->toBe(['Gulf Builders']);

    $entry = $contract->vatEntries()->sole();
    $this->actingAs($this->user)->put(route('vat.update', $entry), ['settled_on' => '2026-10-18'])->assertSessionHasErrors('settled_on');
    $this->actingAs($this->user)->put(route('vat.update', $entry), ['settled_on' => '2026-03-01'])->assertSessionHasNoErrors();
    expect((float) ($this->props)('vat.index')['summary']['in'])->toBe(600.0);

    $outsider = User::factory()->create(['company_id' => Property::factory()->create()->company_id]);
    $this->actingAs($outsider)->put(route('vat.update', $entry), ['settled_on' => null])->assertNotFound();
});

test('the report puts VAT beside expenses by month and by year', function () {
    $income = fn (string $on) => PropertyIncome::factory()->create(['property_id' => $this->property->id, 'amount' => 10000, 'received_on' => $on, 'status' => 'received'])->syncVat(['basis' => 'percentage', 'rate' => 5]);
    $income('2025-06-01');
    $income('2026-02-10');
    Commission::factory()->create(['client_id' => $this->client->id, 'property_id' => $this->property->id, 'amount' => 1000, 'received_on' => '2026-02-20'])->syncVat(['basis' => 'amount', 'years' => [['amount' => 50]]]);
    HeadLease::factory()->create(['property_id' => $this->property->id])->syncVat(['basis' => 'amount', 'years' => [['amount' => 120, 'settled_on' => '2026-03-01']]]);
    OtherPayment::factory()->create(['property_id' => $this->property->id, 'type' => 'electricity', 'amount' => 700, 'payment_date' => '2026-02-10', 'status' => 'paid']);

    $report = ($this->props)('reports.vat');
    expect($report['figures'])->toMatchArray(['in' => 550, 'out' => 120, 'net' => 430, 'expenses' => 700])
        ->and($report['months'])->toHaveCount(12)
        ->and($report['months'][1])->toEqual(['time' => '2026-02', 'in' => 550, 'out' => 0, 'net' => 550, 'expenses' => 700])
        ->and(array_column($report['years'], 'in', 'time'))->toEqual(['2026' => 550, '2025' => 500])
        ->and($report['entries']['data'])->toHaveCount(3);

    $march = ($this->props)('reports.vat', ['period' => '2026-03-01..2026-03-31']);
    expect($march['figures'])->toMatchArray(['in' => 0, 'out' => 120, 'expenses' => 0]);

    $this->actingAs($this->user)->getJson(route('reports.vat.download', ['period' => 'last_year']))->assertOk()->assertJsonCount(1, 'entries');
});
