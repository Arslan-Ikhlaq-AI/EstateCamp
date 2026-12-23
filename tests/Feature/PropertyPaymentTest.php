<?php

use App\Models\CashHandover;
use App\Models\Cheque;
use App\Models\Client;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\ExtraIncome;
use App\Models\HeadLease;
use App\Models\MaintenanceCategory;
use App\Models\MaintenanceContract;
use App\Models\MaintenanceJob;
use App\Models\MaintenanceStatus;
use App\Models\OtherPayment;
use App\Models\Property;
use App\Models\Room;
use App\Models\RoomRental;
use App\Models\User;
use App\Models\UserRole;
use App\Models\UtilityMeter;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(10, 0));
    Storage::fake(Cheque::IMAGE_DISK);
    $this->proof = fn () => ['proof_image' => UploadedFile::fake()->image('transfer.jpg')];
    $this->chequePhotos = fn () => ['front_image' => UploadedFile::fake()->image('front.jpg'), 'back_image' => UploadedFile::fake()->image('back.jpg')];

    $this->property = Property::factory()->create();
    $this->user = User::factory()->create(['company_id' => $this->property->company_id]);
    $this->room = fn (string $number) => Room::factory()->create(['property_id' => $this->property->id, 'room_number' => $number, 'capacity' => 4, 'monthly_rent' => 2000]);
    $this->client = fn (string $name) => Client::factory()->create(['company_id' => $this->property->company_id, 'name' => $name]);
    $this->job = fn (string $finishedOn, array $attributes) => MaintenanceJob::factory()->completed()->create([
        'property_id' => $this->property->id,
        'reported_on' => $finishedOn,
        'completed_on' => $finishedOn,
        'payment_method' => null,
        ...$attributes,
    ]);
    $this->page = fn () => $this->actingAs($this->user)->get(route('properties.payments', $this->property))->assertOk();
    $this->pageFor = fn (string $period) => $this->actingAs($this->user)->get(route('properties.payments', [$this->property, 'period' => $period]))->assertOk();
    $this->rentalAt = fn (float $rent) => RoomRental::factory()->forRooms(($this->room)('R-20'))->create([
        'client_id' => ($this->client)('Gulf Crew Services')->id,
        'start_date' => '2026-10-01',
        'monthly_rent' => $rent,
        'security_deposit' => 0,
    ]);
    $this->collectFrom = fn (RoomRental $rental, array $payment) => $this->actingAs($this->user)
        ->post(route('properties.billing.store', $this->property), ['account' => 'rental', 'account_id' => $rental->id, 'through' => '2026-10-31', ...$payment]);
});

test('lists contract cheques apart from short-term ones, with earlier ones still to deal with, and what each part comes to', function () {
    $contract = Contract::factory()->active()->create(['client_id' => ($this->client)('Al Hajar Contracting')->id, 'start_date' => '2026-08-01', 'end_date' => '2027-07-31']);
    ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $this->property->id, 'unit_type' => 'room', 'room_id' => ($this->room)('R-1')->id, 'monthly_rate' => 2000]);
    // Cleared in August, so done with.
    Cheque::factory()->forAgreement($contract)->create(['sequence' => 1, 'cheque_date' => '2026-08-01', 'amount' => 2000, 'status' => 'cleared', 'cleared_on' => '2026-08-02']);
    // In hand since September and not deposited yet, so brought into October.
    $september = Cheque::factory()->forAgreement($contract)->held()->create(['sequence' => 2, 'cheque_date' => '2026-09-01', 'amount' => 2000]);
    $october = Cheque::factory()->forAgreement($contract)->create(['sequence' => 3, 'cheque_date' => '2026-10-01', 'amount' => 2000]);
    Cheque::factory()->forAgreement($contract)->create(['sequence' => 4, 'cheque_date' => '2026-11-01', 'amount' => 2000]);

    $rental = RoomRental::factory()->forRooms(($this->room)('R-2'))->create([
        'client_id' => ($this->client)('Gulf Crew Services')->id,
        'start_date' => '2026-10-01',
        'monthly_rent' => 2400,
        'security_deposit' => 0,
    ]);
    $rentalCheque = Cheque::factory()->create([
        'company_id' => $rental->company_id,
        'direction' => 'received',
        'chequeable_type' => $rental->getMorphClass(),
        'chequeable_id' => $rental->id,
        'cheque_date' => '2026-10-05',
        'amount' => 2400,
        'status' => 'received',
        'cheque_number' => '402611',
    ]);

    // A contract renting only in another property is not listed.
    $elsewhere = Contract::factory()->active()->create(['client_id' => ($this->client)('Elsewhere Trading')->id]);
    ContractLine::factory()->create(['contract_id' => $elsewhere->id]);
    Cheque::factory()->forAgreement($elsewhere)->create(['cheque_date' => '2026-10-01']);

    ($this->page)()->assertInertia(fn (Assert $page) => $page
        ->component('Properties/Payments')
        ->where('period.from', '2026-10-01')
        ->where('period.to', '2026-10-31')
        ->has('incoming.contractCheques', 2)
        ->where('incoming.contractCheques.0.id', $september->id)
        ->where('incoming.contractCheques.0.isOverdue', true)
        ->where('incoming.contractCheques.0.party.name', 'Al Hajar Contracting')
        ->where('incoming.contractCheques.1.id', $october->id)
        ->missing('incoming.chequesToSubmit')
        ->has('incoming.rentalCheques', 1)
        ->where('incoming.rentalCheques.0.id', $rentalCheque->id)
        ->where('incoming.rentalCheques.0.agreement.type', 'room_rental')
        ->has('incoming.rentals', 1)
        ->where('incoming.rentals.0.key', "rental:{$rental->id}")
        ->where('summary.cheques.expected', ['count' => 2, 'amount' => 4000])
        ->where('summary.cheques.received', ['count' => 0, 'amount' => 0])
        ->where('summary.cheques.waiting', ['count' => 2, 'amount' => 4000])
        ->where('summary.cheques.inHand', ['count' => 1, 'amount' => 2000])
        ->where('summary.bank.chequesWaiting', ['count' => 0, 'amount' => 0])
        ->where('summary.cash.toCollect', 2400)
        ->where('collectionMethods', ['cash', 'bank_transfer', 'card', 'cheque'])
    );
});

test('lists a cheque cashed this month whatever its date, and counts its money in the month it was cashed', function () {
    $contract = Contract::factory()->active()->create(['client_id' => ($this->client)('Al Hajar Contracting')->id, 'start_date' => '2026-08-01', 'end_date' => '2027-07-31']);
    ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $this->property->id, 'unit_type' => 'room', 'room_id' => ($this->room)('R-1')->id, 'monthly_rate' => 2000]);
    $cheque = fn (int $sequence, string $date, string $clearedOn, float $amount) => Cheque::factory()->forAgreement($contract)->create([
        'sequence' => $sequence,
        'cheque_date' => $date,
        'amount' => $amount,
        'status' => 'cleared',
        'cleared_on' => $clearedOn,
    ]);
    $late = $cheque(2, '2026-09-01', '2026-10-05', 2000);
    $early = $cheque(3, '2026-10-01', '2026-09-28', 3000);
    $ahead = $cheque(4, '2026-11-01', '2026-10-10', 4000);

    ($this->pageFor)('2026-10')->assertInertia(fn (Assert $page) => $page
        ->has('incoming.contractCheques', 3)
        ->where('incoming.contractCheques.0.id', $late->id)
        ->where('incoming.contractCheques.1.id', $early->id)
        ->where('incoming.contractCheques.2.id', $ahead->id)
        ->where('summary.cheques.received', ['count' => 2, 'amount' => 6000])
        ->where('summary.income.contractCheques', 6000)
        ->where('summary.income.rentalCheques', 0)
    );

    ($this->pageFor)('2026-09')->assertInertia(fn (Assert $page) => $page
        ->has('incoming.contractCheques', 2)
        ->where('summary.cheques.received', ['count' => 1, 'amount' => 3000])
        ->where('summary.income.contractCheques', 3000)
    );

    ($this->pageFor)('2026-11')->assertInertia(fn (Assert $page) => $page
        ->has('incoming.contractCheques', 1)
        ->where('incoming.contractCheques.0.id', $ahead->id)
        ->where('summary.cheques.received', ['count' => 0, 'amount' => 0])
    );
});

test('lists the head lease and maintenance contracts paid from here, with what is due and what was paid', function () {
    $lease = HeadLease::factory()->create(['property_id' => $this->property->id, 'start_date' => '2026-01-01', 'end_date' => '2026-12-31', 'annual_rent' => 240000, 'payments_per_year' => 4]);
    Cheque::factory()->forAgreement($lease)->create(['sequence' => 1, 'cheque_date' => '2026-01-01', 'amount' => 60000, 'status' => 'cleared', 'cleared_on' => '2026-01-03']);
    // Given to the landlord in July and not cashed yet, so still to pay.
    $july = Cheque::factory()->forAgreement($lease)->held()->create(['sequence' => 3, 'cheque_date' => '2026-07-01', 'amount' => 60000]);
    $october = Cheque::factory()->forAgreement($lease)->create(['sequence' => 4, 'cheque_date' => '2026-10-01', 'amount' => 60000, 'status' => 'cleared', 'cleared_on' => '2026-10-02']);

    $drainage = MaintenanceContract::factory()->create([
        'property_id' => $this->property->id,
        'service' => 'drainage',
        'vendor_name' => 'Gulf Sewage Services',
        'start_date' => '2026-06-01',
        'end_date' => '2027-05-31',
        'contract_value' => 12000,
        'payment_terms' => 'cheques',
        'payments_per_year' => 4,
    ]);
    $drainageCheque = Cheque::factory()->forAgreement($drainage)->create(['sequence' => 2, 'cheque_date' => '2026-09-01', 'amount' => 3000]);

    // A contract that ran out last year with nothing left to pay, and one at another property, are left out.
    MaintenanceContract::factory()->create(['property_id' => $this->property->id, 'start_date' => '2025-01-01', 'end_date' => '2025-12-31']);
    MaintenanceContract::factory()->create();

    // Landlord cheques are for super admins only: anyone else sees the contracts with companies.
    ($this->page)()->assertInertia(fn (Assert $page) => $page
        ->where('can.seeLandlordCheques', false)
        ->has('outgoing.agreements', 1)
        ->where('outgoing.agreements.0.key', "maintenance_contract:{$drainage->id}")
        ->where('summary.agreements.due', 3000)
    );

    $this->user->forceFill(['user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id])->save();
    $this->user = $this->user->fresh();

    ($this->page)()->assertInertia(fn (Assert $page) => $page
        ->where('can.seeLandlordCheques', true)
        ->has('outgoing.agreements', 2)
        ->where('outgoing.agreements.0.key', "head_lease:{$lease->id}")
        ->where('outgoing.agreements.0.due', 60000)
        ->where('outgoing.agreements.0.paidInPeriod', 60000)
        ->where('outgoing.agreements.0.paid', 120000)
        ->where('outgoing.agreements.0.left', 60000)
        ->has('outgoing.agreements.0.cheques', 2)
        ->where('outgoing.agreements.0.cheques.0.id', $july->id)
        ->where('outgoing.agreements.0.cheques.0.party.type', 'landlord')
        ->where('outgoing.agreements.0.cheques.1.id', $october->id)
        ->where('outgoing.agreements.1.key', "maintenance_contract:{$drainage->id}")
        ->where('outgoing.agreements.1.service', 'drainage')
        ->where('outgoing.agreements.1.party.name', 'Gulf Sewage Services')
        ->where('outgoing.agreements.1.due', 3000)
        ->where('outgoing.agreements.1.nextChequeOn', '2026-09-01')
        ->where('outgoing.agreements.1.cheques.0.id', $drainageCheque->id)
        ->where('summary.toPay', 63000)
        ->where('summary.paidOut', 60000)
    );
});

test('lists maintenance bills still to pay, those paid this month and finished work still to cost', function () {
    $unpaid = ($this->job)('2026-09-20', ['amount' => 450]);
    $paid = ($this->job)('2026-10-02', ['amount' => 300, 'paid_on' => '2026-10-05', 'payment_method' => 'bank_transfer']);
    $toCost = ($this->job)('2026-10-10', ['amount' => null]);
    // Paid last month, and work not finished yet, are left out.
    ($this->job)('2026-09-01', ['amount' => 200, 'paid_on' => '2026-09-03']);
    MaintenanceJob::factory()->create(['property_id' => $this->property->id]);

    ($this->page)()->assertInertia(fn (Assert $page) => $page
        ->has('outgoing.billsToPay', 2)
        ->where('outgoing.billsToPay.0.id', $toCost->id)
        ->where('outgoing.billsToPay.0.amount', null)
        ->where('outgoing.billsToPay.1.id', $unpaid->id)
        ->has('outgoing.bankBills', 1)
        ->where('outgoing.bankBills.0.id', $paid->id)
        ->where('outgoing.bankBills.0.isPaid', true)
        ->where('summary.outCash.toPay', ['count' => 1, 'amount' => 450])
        ->where('summary.outCash.toCost', 1)
        ->where('summary.toPay', 450)
        ->where('summary.paidOut', 300)
        ->where('billPaymentMethods', MaintenanceJob::PAYMENT_METHODS)
    );
});

test('pays finished work with its cost in one go', function () {
    Storage::fake(MaintenanceJob::INVOICE_DISK);
    $job = ($this->job)('2026-10-10', ['amount' => null]);

    $this->actingAs($this->user)
        ->from(route('properties.payments', $this->property))
        ->post(route('maintenance-bills.pay', $job), [
            'paid_on' => '2026-10-17',
            'payment_method' => 'cash',
            'amount' => 375,
            'invoice' => UploadedFile::fake()->image('invoice.jpg'),
            'payment_front_image' => UploadedFile::fake()->image('receipt.jpg'),
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect(route('properties.payments', $this->property));

    $job->refresh();

    expect((float) $job->amount)->toBe(375.0)
        ->and($job->paid_on->toDateString())->toBe('2026-10-17')
        ->and($job->voucher_number)->toBe('PV-2026-0001');
});

test('adds maintenance from the payments page, paid as it is added, and lists its payment there', function () {
    Storage::fake(MaintenanceJob::INVOICE_DISK);

    $this->actingAs($this->user)
        ->get(route('maintenance.create', ['property' => $this->property->id, 'from' => 'payments']))
        ->assertInertia(fn (Assert $page) => $page
            ->component('Maintenance/Form')
            ->where('defaults.property_id', $this->property->id)
            ->where('defaults.from_payments', true)
        );

    $this->actingAs($this->user)
        ->post(route('maintenance.store'), [
            'from_payments' => true,
            'property_id' => $this->property->id,
            'unit_type' => 'property',
            'maintenance_category_id' => MaintenanceCategory::query()->where('is_active', true)->value('id'),
            'maintenance_status_id' => MaintenanceStatus::query()->where('is_active', true)->where('stage', 'open')->value('id'),
            'title' => 'Water motor replaced',
            'priority' => 'normal',
            'reported_on' => '2026-10-17',
            'amount' => 850,
            'payment_method' => 'bank_transfer',
            'paid_on' => '2026-10-17',
            'invoice' => UploadedFile::fake()->image('invoice.jpg'),
            'payment_front_image' => UploadedFile::fake()->image('transfer.png'),
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect(route('properties.payments', ['property' => $this->property, 'tab' => 'out']));

    $job = MaintenanceJob::query()->sole();

    expect((float) $job->amount)->toBe(850.0)
        ->and($job->paid_on->toDateString())->toBe('2026-10-17')
        ->and($job->voucher_number)->toBe('PV-2026-0001')
        ->and($job->paid_by)->toBe($this->user->id);

    $this->actingAs($this->user)
        ->get(route('properties.payments', ['property' => $this->property, 'tab' => 'out']))
        ->assertInertia(fn (Assert $page) => $page
            ->where('tab', 'out')
            ->has('outgoing.bankBills', 1)
            ->where('outgoing.bankBills.0.id', $job->id)
            ->where('outgoing.bankBills.0.isPaid', true)
            ->where('summary.paidOut', 850)
        );
});

test('maintenance added from the payments page needs its payment', function () {
    $this->actingAs($this->user)
        ->post(route('maintenance.store'), [
            'from_payments' => true,
            'property_id' => $this->property->id,
            'unit_type' => 'property',
            'maintenance_category_id' => MaintenanceCategory::query()->where('is_active', true)->value('id'),
            'maintenance_status_id' => MaintenanceStatus::query()->where('is_active', true)->where('stage', 'open')->value('id'),
            'title' => 'Water motor replaced',
            'priority' => 'normal',
            'reported_on' => '2026-10-17',
        ])
        ->assertSessionHasErrors(['amount', 'payment_method', 'paid_on']);

    expect(MaintenanceJob::query()->count())->toBe(0);
});

test('splits what short-term rentals paid into bank and cash, keeping cash with the camp boss until an admin confirms it', function () {
    $rental = RoomRental::factory()->forRooms(($this->room)('R-5'))->create([
        'client_id' => ($this->client)('Gulf Crew Services')->id,
        'start_date' => '2026-09-01',
        'monthly_rent' => 3000,
        'security_deposit' => 0,
    ]);
    $pay = fn (string $paidOn, float $amount, string $method) => $rental->recordPayment(['paid_on' => $paidOn, 'amount' => $amount, 'purpose' => 'rent', 'method' => $method]);
    $transfer = $pay('2026-10-03', 1000, 'bank_transfer');
    $card = $pay('2026-10-04', 500, 'card');
    $cash = $pay('2026-10-05', 800, 'cash');
    // Taken in September and not handed over yet, so still listed.
    $septemberCash = $pay('2026-09-20', 300, 'cash');
    // Taken in September and handed over, so done with.
    $pay('2026-09-10', 200, 'cash')->forceFill(['handed_over_at' => '2026-09-30 17:00:00', 'handed_over_to' => $this->user->id])->save();
    $pay('2026-10-06', 50, 'cash')->void(today(), 'Typed twice.');
    // Handed over in October, so counted as handed over.
    $handedOver = $pay('2026-10-02', 400, 'cash');
    $handedOver->forceFill(['handed_over_at' => '2026-10-10 12:00:00', 'handed_over_to' => $this->user->id])->save();
    $card->verify($this->user);

    ($this->page)()->assertInertia(fn (Assert $page) => $page
        ->has('incoming.bankReceipts', 2)
        ->where('incoming.bankReceipts.0.id', $card->id)
        ->where('incoming.bankReceipts.0.awaitsVerification', false)
        ->where('incoming.bankReceipts.1.id', $transfer->id)
        ->where('incoming.bankReceipts.1.awaitsVerification', true)
        ->has('incoming.cashReceipts', 3)
        ->where('incoming.cashReceipts.0.id', $cash->id)
        ->where('incoming.cashReceipts.0.awaitsHandover', true)
        ->where('incoming.cashReceipts.1.id', $handedOver->id)
        ->where('incoming.cashReceipts.1.awaitsHandover', false)
        ->where('incoming.cashReceipts.1.handedOverOn', '2026-10-10')
        ->where('incoming.cashReceipts.1.handedOverTo', $this->user->name)
        ->where('incoming.cashReceipts.2.id', $septemberCash->id)
        ->where('summary.bank.transfers', ['count' => 1, 'amount' => 500])
        ->where('summary.bank.notVerified', ['count' => 1, 'amount' => 1000])
        ->where('summary.bank.received', 500)
        ->where('summary.cash.collected', ['count' => 2, 'amount' => 1200])
        ->where('summary.cash.handedOver', ['count' => 1, 'amount' => 400])
        ->where('summary.cash.withCampBoss', ['count' => 2, 'amount' => 1100])
        ->where('can.confirmCash', false)
    );
});

test('records what a short-term rental paid as cash, a transfer or a cheque, and a cheque moves straight up to the bank section', function () {
    $rental = RoomRental::factory()->forRooms(($this->room)('R-8'))->create(['client_id' => ($this->client)('Gulf Crew Services')->id, 'start_date' => '2026-10-01', 'monthly_rent' => 3000, 'security_deposit' => 0]);
    $collect = fn (array $payment) => $this->actingAs($this->user)
        ->post(route('properties.billing.store', $this->property), ['account' => 'rental', 'account_id' => $rental->id, 'through' => '2026-10-31', ...$payment])
        ->assertSessionHasNoErrors();

    $collect(['amount' => 1000, 'method' => 'cash']);
    $collect(['amount' => 800, 'method' => 'bank_transfer', ...($this->proof)()]);
    $collect(['amount' => 1200, 'method' => 'cheque', 'cheque_number' => '000417', 'bank_name' => 'Mashreq', 'cheque_date' => '2026-10-17', ...($this->chequePhotos)()]);

    $cheque = Cheque::query()->where('chequeable_id', $rental->id)->sole();
    expect($cheque)->status->toBe('deposited')->cheque_number->toBe('000417')->and($rental->payments()->count())->toBe(2);

    ($this->page)()->assertInertia(fn (Assert $page) => $page
        ->has('incoming.cashReceipts', 1)
        ->has('incoming.bankReceipts', 1)
        ->has('incoming.rentalCheques', 1)
        ->where('incoming.rentalCheques.0.id', $cheque->id)
        ->where('summary.bank.received', 0)
        ->where('summary.bank.notVerified', ['count' => 1, 'amount' => 800])
        ->where('summary.bank.chequesWaiting', ['count' => 1, 'amount' => 1200])
    );

    $this->actingAs($this->user)->post(route('cheques.settle', $cheque), ['date' => '2026-10-17'])->assertSessionHasNoErrors();

    ($this->page)()->assertInertia(fn (Assert $page) => $page
        ->has('incoming.rentalCheques', 1)
        ->where('summary.bank.received', 1200)
        ->where('summary.income.rentalCheques', 1200)
        ->where('summary.income.contractCheques', 0)
    );
});

test('takes the date paid as the company\'s today, not the server\'s, and does not check it for a cheque', function () {
    // 22:30 UTC is already the next day in Dubai, where the browser fills in the date.
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(22, 30));
    $rental = RoomRental::factory()->forRooms(($this->room)('R-8'))->create(['client_id' => ($this->client)('Gulf Crew Services')->id, 'start_date' => '2026-10-01', 'monthly_rent' => 3000]);
    $collect = fn (array $payment) => $this->actingAs($this->user)
        ->post(route('properties.billing.store', $this->property), ['account' => 'rental', 'account_id' => $rental->id, 'through' => '2026-10-31', ...$payment]);

    $collect(['amount' => 500, 'method' => 'cheque', 'paid_on' => '2026-10-20', 'cheque_number' => '000420', 'bank_name' => 'Mashreq', 'cheque_date' => '2026-10-18', ...($this->chequePhotos)()])
        ->assertSessionHasNoErrors();
    $collect(['amount' => 500, 'method' => 'cash', 'paid_on' => '2026-10-18'])->assertSessionHasNoErrors();
    $collect(['amount' => 500, 'method' => 'cash', 'paid_on' => '2026-10-19'])->assertSessionHasErrors('paid_on');

    expect($rental->payments()->sole()->paid_on->toDateString())->toBe('2026-10-18');

    // The cheque page checks its dates the same way.
    $this->actingAs($this->user)
        ->post(route('cheques.settle', Cheque::query()->where('chequeable_id', $rental->id)->sole()), ['date' => '2026-10-18'])
        ->assertSessionHasNoErrors();
});

test('lists each payment with its proof photo, to look at or download', function () {
    $rental = RoomRental::factory()->forRooms(($this->room)('R-8'))->create(['client_id' => ($this->client)('Gulf Crew Services')->id, 'start_date' => '2026-10-01', 'monthly_rent' => 3000]);
    $this->actingAs($this->user)
        ->post(route('properties.billing.store', $this->property), ['account' => 'rental', 'account_id' => $rental->id, 'through' => '2026-10-31', 'amount' => 800, 'method' => 'bank_transfer', 'reference' => 'TRX-77', ...($this->proof)()])
        ->assertSessionHasNoErrors();
    $transfer = $rental->payments()->sole();

    ($this->page)()->assertInertia(fn (Assert $page) => $page
        ->where('incoming.bankReceipts.0.proofImageUrl', $transfer->proofImageUrl())
        ->where('incoming.bankReceipts.0.reference', 'TRX-77')
    );

    $this->actingAs($this->user)
        ->get(route('rental-payments.proof', ['rentalPayment' => $transfer->id, 'download' => 1]))
        ->assertOk()
        ->assertDownload();
});

test('a cheque counts as paid once submitted, takes the rental off rent to collect, and is owed again if it bounces', function () {
    $rental = ($this->rentalAt)(1000);

    ($this->pageFor)('2026-11')->assertInertia(fn (Assert $page) => $page->where('incoming.rentals.0.statement.toPay', 2000));

    ($this->collectFrom)($rental, ['amount' => 2000, 'method' => 'cheque', 'cheque_number' => '000418', 'bank_name' => 'Mashreq', 'cheque_date' => '2026-10-17', ...($this->chequePhotos)()])->assertSessionHasNoErrors();

    ($this->pageFor)('2026-11')->assertInertia(fn (Assert $page) => $page
        ->where('incoming.rentals.0.statement.toPay', 0)
        ->where('incoming.rentals.0.chequesInHand.count', 0)
        ->where('summary.cash.toCollect', 0)
        ->where('summary.cash.owing', 0)
    );

    $cheque = Cheque::query()->where('chequeable_id', $rental->id)->sole();
    $cheque->bounce(today());

    ($this->pageFor)('2026-11')->assertInertia(fn (Assert $page) => $page
        ->where('incoming.rentals.0.statement.toPay', 2000)
        ->where('summary.cash.owing', 1)
    );
});

test('a submitted cheque once approved is a receipt and is not counted twice', function () {
    $rental = ($this->rentalAt)(1000);

    ($this->collectFrom)($rental, ['amount' => 1500, 'method' => 'cheque', 'cheque_number' => '000419', 'bank_name' => 'Mashreq', 'cheque_date' => '2026-10-17', ...($this->chequePhotos)()])->assertSessionHasNoErrors();

    $this->actingAs($this->user)
        ->post(route('cheques.settle', Cheque::query()->where('chequeable_id', $rental->id)->sole()), ['date' => '2026-10-17'])
        ->assertSessionHasNoErrors();

    ($this->pageFor)('2026-11')->assertInertia(fn (Assert $page) => $page->where('incoming.rentals.0.statement.toPay', 500));
});

test('a contract cannot be paid by cheque from the payments page, and a cheque needs its details', function () {
    $rental = RoomRental::factory()->forRooms(($this->room)('R-9'))->create(['client_id' => ($this->client)('Gulf Crew Services')->id, 'start_date' => '2026-10-01', 'monthly_rent' => 3000]);
    $contract = Contract::factory()->active()->create(['client_id' => ($this->client)('Al Hajar Contracting')->id, 'start_date' => '2026-08-01', 'end_date' => '2027-07-31']);
    ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $this->property->id, 'unit_type' => 'room', 'room_id' => ($this->room)('R-10')->id, 'monthly_rate' => 2000]);

    $this->actingAs($this->user)
        ->post(route('properties.billing.store', $this->property), ['account' => 'contract', 'account_id' => $contract->id, 'through' => '2026-10-31', 'amount' => 500, 'method' => 'cheque', 'cheque_number' => '1', 'bank_name' => 'Mashreq', 'cheque_date' => '2026-10-17'])
        ->assertSessionHasErrors('method');

    $this->actingAs($this->user)
        ->post(route('properties.billing.store', $this->property), ['account' => 'rental', 'account_id' => $rental->id, 'through' => '2026-10-31', 'amount' => 500, 'method' => 'cheque'])
        ->assertSessionHasErrors(['cheque_number', 'bank_name', 'cheque_date', 'front_image', 'back_image']);

    expect(Cheque::query()->count())->toBe(0);
});

test('an admin confirms receiving the cash still with the camp boss', function () {
    $admin = User::factory()->create(['company_id' => $this->property->company_id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);
    $rental = RoomRental::factory()->forRooms(($this->room)('R-6'))->create(['client_id' => ($this->client)('Gulf Crew Services')->id, 'start_date' => '2026-10-01', 'monthly_rent' => 3000]);
    $cash = $rental->recordPayment(['paid_on' => '2026-10-05', 'amount' => 800, 'purpose' => 'rent', 'method' => 'cash']);
    $transfer = $rental->recordPayment(['paid_on' => '2026-10-06', 'amount' => 500, 'purpose' => 'rent', 'method' => 'bank_transfer']);
    $otherProperty = Property::factory()->create(['company_id' => $this->property->company_id]);
    $elsewhere = RoomRental::factory()->forRooms(Room::factory()->create(['property_id' => $otherProperty->id]))->create(['client_id' => ($this->client)('Elsewhere Trading')->id])
        ->recordPayment(['paid_on' => '2026-10-05', 'amount' => 900, 'purpose' => 'rent', 'method' => 'cash']);

    $this->actingAs($admin)->get(route('properties.payments', $this->property))->assertInertia(fn (Assert $page) => $page->where('can.confirmCash', true));

    $this->actingAs($admin)
        ->post(route('properties.cash-handover.store', $this->property), ['receipts' => [$cash->id, $transfer->id, $elsewhere->id]])
        ->assertRedirect()
        ->assertSessionHas('success');

    expect($cash->fresh())
        ->handed_over_at->not->toBeNull()
        ->handed_over_to->toBe($admin->id)
        ->and($transfer->fresh()->handed_over_at)->toBeNull()
        ->and($elsewhere->fresh()->handed_over_at)->toBeNull();

    $this->actingAs($admin)
        ->post(route('properties.cash-handover.store', $this->property), ['receipts' => [$cash->id]])
        ->assertSessionHasErrors('receipts');
});

test('splits bills paid out into bank and cash and lists the property expenses on their own, keeping the camp boss\'s cash spending to settle', function () {
    $byCheque = ($this->job)('2026-10-03', ['amount' => 700, 'paid_on' => '2026-10-04', 'payment_method' => 'cheque']);
    $inCash = ($this->job)('2026-10-05', ['amount' => 150, 'paid_on' => '2026-10-06', 'payment_method' => 'cash']);
    // Paid in cash in September and not settled yet, so still listed.
    $septemberCash = ($this->job)('2026-09-10', ['amount' => 90, 'paid_on' => '2026-09-12', 'payment_method' => 'cash']);
    // Paid in cash in September and settled, so done with.
    ($this->job)('2026-09-10', ['amount' => 60, 'paid_on' => '2026-09-12', 'payment_method' => 'cash', 'handed_over_at' => '2026-09-30 17:00:00']);
    $transfer = OtherPayment::factory()->create(['property_id' => $this->property->id, 'status' => 'paid', 'method' => 'bank_transfer', 'amount' => 400, 'payment_date' => '2026-10-08']);
    $tanker = OtherPayment::factory()->paid()->create(['property_id' => $this->property->id, 'amount' => 120, 'payment_date' => '2026-10-09']);
    $pending = OtherPayment::factory()->create(['property_id' => $this->property->id, 'amount' => 300, 'payment_date' => '2026-10-20']);

    ($this->page)()->assertInertia(fn (Assert $page) => $page
        ->where('outgoing.bankBills.0.id', $byCheque->id)
        ->has('outgoing.cashBills', 2)
        ->where('outgoing.cashBills.0.id', $inCash->id)
        ->where('outgoing.cashBills.0.awaitsHandover', true)
        ->where('outgoing.cashBills.1.id', $septemberCash->id)
        ->where('outgoing.expenses', fn ($expenses) => collect($expenses)->pluck('id')->all() === [$pending->id, $tanker->id, $transfer->id])
        ->where('summary.outBank.bills', ['count' => 1, 'amount' => 700])
        ->where('summary.outBank.byCheque', ['count' => 1, 'amount' => 700])
        ->where('summary.outCash.toPay', ['count' => 0, 'amount' => 0])
        ->where('summary.outCash.spent', ['count' => 1, 'amount' => 150])
        ->where('summary.outCash.toSettle', ['count' => 2, 'amount' => 240])
        ->where('summary.propertyExpenses.paid', ['count' => 2, 'amount' => 520])
        ->where('summary.propertyExpenses.cash', ['count' => 1, 'amount' => 120])
        ->where('summary.propertyExpenses.bank', ['count' => 1, 'amount' => 400])
        ->where('summary.propertyExpenses.toPay', ['count' => 1, 'amount' => 300])
        ->where('summary.propertyExpenses.withCampBoss', ['count' => 1, 'amount' => 120])
        ->where('summary.expenses.bills', 850)
        ->where('summary.expenses.others', 520)
    );
});

test('sums up the camp boss\'s cash to hand over and the income, expenses and profit of the period', function () {
    $contract = Contract::factory()->active()->create(['client_id' => ($this->client)('Al Hajar Contracting')->id, 'start_date' => '2026-08-01', 'end_date' => '2027-07-31']);
    ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $this->property->id, 'unit_type' => 'room', 'room_id' => ($this->room)('R-1')->id, 'monthly_rate' => 5000]);
    Cheque::factory()->forAgreement($contract)->create(['cheque_date' => '2026-10-01', 'amount' => 5000, 'status' => 'cleared', 'cleared_on' => '2026-10-03']);
    $rental = RoomRental::factory()->forRooms(($this->room)('R-2'))->create(['client_id' => ($this->client)('Gulf Crew Services')->id, 'start_date' => '2026-09-01', 'monthly_rent' => 3000, 'security_deposit' => 0]);
    $pay = fn (string $paidOn, float $amount, string $method) => $rental->recordPayment(['paid_on' => $paidOn, 'amount' => $amount, 'purpose' => 'rent', 'method' => $method]);
    $pay('2026-10-02', 1000, 'bank_transfer')->verify($this->user);
    // Paid into the bank but not found there by an admin yet, so not counted.
    $pay('2026-10-03', 700, 'bank_transfer');
    $pay('2026-10-04', 900, 'cash');
    $pay('2026-10-05', 300, 'cash')->forceFill(['handed_over_at' => '2026-10-10 12:00:00'])->save();
    // Collected in September and still with the camp boss.
    $pay('2026-09-25', 200, 'cash');
    $lease = HeadLease::factory()->create(['property_id' => $this->property->id, 'start_date' => '2026-01-01', 'end_date' => '2026-12-31']);
    Cheque::factory()->forAgreement($lease)->create(['cheque_date' => '2026-10-01', 'amount' => 2500, 'status' => 'cleared', 'cleared_on' => '2026-10-02']);
    $drainage = MaintenanceContract::factory()->create(['property_id' => $this->property->id, 'service' => 'drainage', 'start_date' => '2026-06-01', 'end_date' => '2027-05-31']);
    Cheque::factory()->forAgreement($drainage)->create(['cheque_date' => '2026-10-01', 'amount' => 600, 'status' => 'cleared', 'cleared_on' => '2026-10-05']);
    ($this->job)('2026-10-06', ['amount' => 250, 'paid_on' => '2026-10-07', 'payment_method' => 'cash']);
    OtherPayment::factory()->paid()->create(['property_id' => $this->property->id, 'amount' => 50, 'payment_date' => '2026-10-08']);
    ExtraIncome::factory()->create(['property_id' => $this->property->id, 'amount' => 4000, 'received_on' => '2026-10-09']);
    ExtraIncome::factory()->cancelled()->create(['property_id' => $this->property->id, 'amount' => 900, 'received_on' => '2026-10-09']);

    ($this->page)()->assertInertia(fn (Assert $page) => $page
        ->where('summary.campBoss', ['received' => 1200, 'spent' => 300, 'settled' => 300, 'broughtForward' => 200, 'kept' => 0, 'keptOn' => null, 'toHandOver' => 800])
        ->where('summary.income', ['contractCheques' => 5000, 'chequesSettled' => 0, 'rentalCheques' => 0, 'transfers' => 1000, 'cash' => 1200, 'propertyIncome' => 0, 'total' => 7200, 'notVerified' => 700])
        ->where('summary.expenses', ['landlord' => 2500, 'contracts' => 600, 'bills' => 250, 'utilities' => 0, 'others' => 50, 'total' => 3400])
        ->where('summary.profit', 3800)
    );
});

test('estimates what the month should bring in and pay out, whenever it is paid, with how much of it is done', function () {
    $contract = Contract::factory()->active()->create(['client_id' => ($this->client)('Al Hajar Contracting')->id, 'start_date' => '2026-08-01', 'end_date' => '2027-07-31']);
    ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $this->property->id, 'unit_type' => 'room', 'room_id' => ($this->room)('R-1')->id, 'monthly_rate' => 5000]);
    // September's cheque, still unpaid, is not this month's: older amounts are not added.
    Cheque::factory()->forAgreement($contract)->held()->create(['cheque_date' => '2026-09-01', 'amount' => 5000]);
    Cheque::factory()->forAgreement($contract)->create(['cheque_date' => '2026-10-01', 'amount' => 5000, 'status' => 'cleared', 'cleared_on' => '2026-10-03']);
    Cheque::factory()->forAgreement($contract)->create(['cheque_date' => '2026-10-15', 'amount' => 2000]);
    Cheque::factory()->forAgreement($contract)->create(['cheque_date' => '2026-11-01', 'amount' => 5000]);
    $rental = RoomRental::factory()->forRooms(($this->room)('R-2'))->create(['client_id' => ($this->client)('Gulf Crew Services')->id, 'start_date' => '2026-10-01', 'monthly_rent' => 3000, 'security_deposit' => 0]);
    $rental->recordPayment(['paid_on' => '2026-10-04', 'amount' => 1000, 'purpose' => 'rent', 'method' => 'cash']);

    $lease = HeadLease::factory()->create(['property_id' => $this->property->id, 'start_date' => '2026-01-01', 'end_date' => '2026-12-31']);
    Cheque::factory()->forAgreement($lease)->create(['cheque_date' => '2026-10-01', 'amount' => 2500, 'status' => 'cleared', 'cleared_on' => '2026-10-02']);
    Cheque::factory()->forAgreement($lease)->create(['cheque_date' => '2026-10-20', 'amount' => 2500]);
    Cheque::factory()->forAgreement($lease)->create(['cheque_date' => '2026-10-10', 'amount' => 2500, 'status' => 'cancelled']);
    $drainage = MaintenanceContract::factory()->create(['property_id' => $this->property->id, 'service' => 'drainage', 'start_date' => '2026-06-01', 'end_date' => '2027-05-31']);
    Cheque::factory()->forAgreement($drainage)->create(['cheque_date' => '2026-10-01', 'amount' => 600]);
    // October's electricity bill is not entered yet, so September's stands in for it.
    $meter = UtilityMeter::factory()->for($this->property)->create();
    OtherPayment::factory()->paid()->create(['property_id' => $this->property->id, 'utility_meter_id' => $meter->id, 'billing_month' => '2026-09-01', 'payment_date' => '2026-09-28', 'amount' => 400]);
    ($this->job)('2026-10-06', ['amount' => 250]);
    ($this->job)('2026-09-20', ['amount' => 999]);
    OtherPayment::factory()->paid()->create(['property_id' => $this->property->id, 'amount' => 50, 'payment_date' => '2026-10-08']);
    OtherPayment::factory()->create(['property_id' => $this->property->id, 'amount' => 100, 'payment_date' => '2026-10-25', 'status' => 'pending']);

    ($this->page)()->assertInertia(fn (Assert $page) => $page
        ->where('summary.estimates.in.lines', [
            'contractRent' => ['amount' => 7000, 'done' => 5000],
            'shortTermRent' => ['amount' => 3000, 'done' => 1000],
            'propertyIncome' => ['amount' => 0, 'done' => 0],
        ])
        ->where('summary.estimates.in.total', 10000)
        ->where('summary.estimates.in.left', 4000)
        ->where('summary.estimates.out.lines', [
            'landlord' => ['count' => 2, 'amount' => 5000, 'done' => 2500],
            'contracts' => ['count' => 1, 'amount' => 600, 'done' => 0],
            'utilities' => ['amount' => 400, 'done' => 0, 'guessed' => 1],
            'bills' => ['amount' => 250, 'done' => 0],
            'others' => ['amount' => 150, 'done' => 50],
        ])
        ->where('summary.estimates.out.total', 6400)
        ->where('summary.estimates.out.done', 2550)
        ->where('summary.estimates.net', 3600)
    );
});

test('a camp boss sees nothing of the landlord: no rent in the totals and no profit', function () {
    $lease = HeadLease::factory()->create(['property_id' => $this->property->id, 'start_date' => '2026-01-01', 'end_date' => '2026-12-31']);
    Cheque::factory()->forAgreement($lease)->create(['cheque_date' => '2026-10-01', 'amount' => 2500, 'status' => 'cleared', 'cleared_on' => '2026-10-02']);
    $drainage = MaintenanceContract::factory()->create(['property_id' => $this->property->id, 'service' => 'drainage', 'start_date' => '2026-06-01', 'end_date' => '2027-05-31']);
    Cheque::factory()->forAgreement($drainage)->create(['cheque_date' => '2026-10-01', 'amount' => 600, 'status' => 'cleared', 'cleared_on' => '2026-10-05']);

    ($this->page)()->assertInertia(fn (Assert $page) => $page
        ->where('summary.expenses.landlord', 2500)
        ->where('summary.expenses.total', 3100)
        ->where('summary.profit', -3100)
    );

    $boss = User::factory()->create(['company_id' => $this->property->company_id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id]);
    $boss->properties()->sync([$this->property->id]);
    $boss->forceFill(['permissions' => ['properties.view', 'property_payments.view', 'out_contract_cheques.view']])->save();

    $this->actingAs($boss)->get(route('properties.payments', $this->property))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->missing('summary.expenses.landlord')
        ->where('summary.expenses.total', 600)
        ->where('summary.profit', null)
        ->missing('summary.estimates.out.lines.landlord')
        ->where('summary.estimates.out.total', 600)
        ->where('summary.estimates.net', null)
        ->where('summary.agreements.paid', 600)
        ->where('can.seeLandlordCheques', false)
    );
});

test('an admin settles the cash collected less the bills the camp boss paid out of it', function () {
    $admin = User::factory()->create(['company_id' => $this->property->company_id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);
    $rental = RoomRental::factory()->forRooms(($this->room)('R-6'))->create(['client_id' => ($this->client)('Gulf Crew Services')->id, 'start_date' => '2026-10-01', 'monthly_rent' => 3000]);
    $cash = $rental->recordPayment(['paid_on' => '2026-10-05', 'amount' => 800, 'purpose' => 'rent', 'method' => 'cash']);
    $bill = ($this->job)('2026-10-06', ['amount' => 150, 'paid_on' => '2026-10-07', 'payment_method' => 'cash']);
    $byBank = ($this->job)('2026-10-06', ['amount' => 500, 'paid_on' => '2026-10-07', 'payment_method' => 'bank_transfer']);
    $tanker = OtherPayment::factory()->paid()->create(['property_id' => $this->property->id, 'amount' => 50, 'payment_date' => '2026-10-08']);
    $elsewhere = MaintenanceJob::factory()->completed()->create(['amount' => 70, 'paid_on' => '2026-10-07', 'payment_method' => 'cash']);

    $this->actingAs($admin)
        ->post(route('properties.cash-handover.store', $this->property), ['receipts' => [$cash->id], 'bills' => [$bill->id, $byBank->id, $elsewhere->id], 'others' => [$tanker->id]])
        ->assertSessionHas('success', 'Cash of 600.00 was confirmed as received: 800.00 collected less 200.00 spent on bills.');

    expect($bill->fresh()->handed_over_to)->toBe($admin->id)
        ->and($tanker->fresh()->handed_over_at)->not->toBeNull()
        ->and($byBank->fresh()->handed_over_at)->toBeNull()
        ->and($elsewhere->fresh()->handed_over_at)->toBeNull();

    $this->actingAs($admin)->get(route('properties.payments', $this->property))->assertInertia(fn (Assert $page) => $page
        ->where('summary.campBoss.toHandOver', 0)
        ->where('summary.outCash.toSettle', ['count' => 0, 'amount' => 0])
    );

    // Put back to pay, a payment no longer counts as settled.
    $this->actingAs($admin)->post(route('other-payments.status', $tanker), ['status' => 'pending'])->assertSessionHasNoErrors();
    expect($tanker->fresh()->handed_over_at)->toBeNull();
});

test('an admin can take less cash than is due, leaving the rest with the camp boss until the next handover', function () {
    $admin = User::factory()->create(['company_id' => $this->property->company_id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);
    $rental = RoomRental::factory()->forRooms(($this->room)('R-6'))->create(['client_id' => ($this->client)('Gulf Crew Services')->id, 'start_date' => '2026-10-01', 'monthly_rent' => 6000]);
    $cash = $rental->recordPayment(['paid_on' => '2026-10-05', 'amount' => 5000, 'purpose' => 'rent', 'method' => 'cash']);

    $this->actingAs($admin)
        ->post(route('properties.cash-handover.store', $this->property), ['receipts' => [$cash->id], 'received' => 5000.01])
        ->assertSessionHasErrors('received');
    expect($cash->fresh()->handed_over_at)->toBeNull();

    $this->actingAs($admin)
        ->post(route('properties.cash-handover.store', $this->property), ['receipts' => [$cash->id], 'kept_before' => 0, 'received' => 4000, 'note' => 'For next month'])
        ->assertSessionHas('success', 'Cash of 4,000.00 was confirmed as received; 1,000.00 stays with the camp boss for the next expenses.');

    expect($cash->fresh()->handed_over_at)->not->toBeNull()
        ->and(CashHandover::query()->sole())
        ->due->toEqual(5000)
        ->received->toEqual(4000)
        ->kept->toEqual(1000)
        ->received_by->toBe($admin->id);

    $this->actingAs($admin)->get(route('properties.payments', $this->property))->assertInertia(fn (Assert $page) => $page
        ->where('summary.campBoss.kept', 1000)
        ->where('summary.campBoss.toHandOver', 1000)
        ->where('summary.cash.keptByCampBoss', 1000)
        ->where('incoming.handovers.0.received', 4000)
        ->where('incoming.handovers.0.note', 'For next month')
    );

    // The camp boss pays a bill out of what they kept; the next handover is what is left of it.
    $bill = ($this->job)('2026-10-20', ['amount' => 300, 'paid_on' => '2026-10-20', 'payment_method' => 'cash']);

    $this->actingAs($admin)
        ->post(route('properties.cash-handover.store', $this->property), ['bills' => [$bill->id], 'kept_before' => 0, 'received' => 700])
        ->assertSessionHasErrors('received');

    $this->actingAs($admin)
        ->post(route('properties.cash-handover.store', $this->property), ['bills' => [$bill->id], 'kept_before' => 1000, 'received' => 700])
        ->assertSessionHasNoErrors();

    expect(CashHandover::query()->latest('id')->first())
        ->kept_before->toEqual(1000)
        ->due->toEqual(700)
        ->kept->toEqual(0);
});

test('cash an area manager takes stays with them until an admin receives it on its row, and cash an admin takes is handed over at once', function () {
    $admin = User::factory()->create(['company_id' => $this->property->company_id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);
    $areaManager = User::factory()->create(['company_id' => $this->property->company_id, 'user_role_id' => UserRole::builtIn(UserRole::AREA_MANAGER)->id]);
    $areaManager->properties()->sync([$this->property->id]);
    $rental = RoomRental::factory()->forRooms(($this->room)('R-6'))->create(['client_id' => ($this->client)('Gulf Crew Services')->id, 'start_date' => '2026-10-01', 'monthly_rent' => 3000]);
    $byCampBoss = $rental->recordPayment(['paid_on' => '2026-10-05', 'amount' => 800, 'purpose' => 'rent', 'method' => 'cash'], $this->user);
    $byAreaManager = $rental->recordPayment(['paid_on' => '2026-10-06', 'amount' => 500, 'purpose' => 'rent', 'method' => 'cash'], $areaManager);
    $byAdmin = $rental->recordPayment(['paid_on' => '2026-10-07', 'amount' => 300, 'purpose' => 'rent', 'method' => 'cash'], $admin);

    expect($byAdmin->awaitsHandover())->toBeFalse()
        ->and($byAdmin->handed_over_to)->toBe($admin->id)
        ->and($byAreaManager->isWithAreaManager())->toBeTrue();

    $this->actingAs($admin)->get(route('properties.payments', $this->property))->assertInertia(fn (Assert $page) => $page
        ->where('incoming.cashReceipts', fn ($receipts) => collect($receipts)->pluck('withAreaManager', 'id')->all() === [$byAdmin->id => false, $byAreaManager->id => true, $byCampBoss->id => false])
        ->where('summary.cash.withCampBoss', ['count' => 1, 'amount' => 800])
        ->where('summary.cash.withAreaManager', ['count' => 1, 'amount' => 500])
        ->where('summary.campBoss.toHandOver', 800)
    );

    // Settling the camp boss leaves the area manager's cash with them.
    $this->actingAs($admin)
        ->post(route('properties.cash-handover.store', $this->property), ['receipts' => [$byCampBoss->id, $byAreaManager->id]])
        ->assertSessionHasNoErrors();
    expect($byCampBoss->fresh()->awaitsHandover())->toBeFalse()
        ->and($byAreaManager->fresh()->isWithAreaManager())->toBeTrue();

    $this->actingAs($areaManager)->post(route('rental-payments.hand-over', $byAreaManager))->assertForbidden();
    $this->actingAs($admin)->post(route('rental-payments.hand-over', $byCampBoss))->assertSessionHasErrors('receipt');
    $this->actingAs($admin)->post(route('rental-payments.hand-over', $byAreaManager))->assertSessionHasNoErrors();

    expect($byAreaManager->fresh())
        ->awaitsHandover()->toBeFalse()
        ->handed_over_to->toBe($admin->id);
});

test('a bank transfer the camp boss records counts only once an admin approves it, and one sent back is owed again', function () {
    $admin = User::factory()->create(['company_id' => $this->property->company_id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);
    $rental = ($this->rentalAt)(3000);
    // The pop-up asks for the day paid, a reference and the transfer photo, which a transfer cannot go without.
    ($this->collectFrom)($rental, ['amount' => 3000, 'method' => 'bank_transfer'])->assertSessionHasErrors('proof_image');
    ($this->collectFrom)($rental, ['amount' => 3000, 'method' => 'bank_transfer', 'paid_on' => '2026-10-15', 'reference' => 'FT-2210', ...($this->proof)()])->assertSessionHasNoErrors();
    $transfer = $rental->payments()->sole();

    expect($transfer->awaitsVerification())->toBeTrue()
        ->and($transfer->paid_on->toDateString())->toBe('2026-10-15')
        ->and($transfer->reference)->toBe('FT-2210')
        ->and($transfer->proof_image_path)->not->toBeNull();
    ($this->page)()->assertInertia(fn (Assert $page) => $page
        ->where('summary.income.transfers', 0)
        ->where('summary.income.notVerified', 3000)
        ->where('summary.cash.toCollect', 0)
        ->where('can.verifyBank', false)
    );
    $this->actingAs($this->user)->post(route('rental-payments.verify', $transfer))->assertForbidden();

    $this->actingAs($admin)->post(route('rental-payments.verify', $transfer))->assertSessionHasNoErrors();
    expect($transfer->fresh())->verified_by->toBe($admin->id);
    ($this->page)()->assertInertia(fn (Assert $page) => $page->where('summary.income.transfers', 3000)->where('summary.income.notVerified', 0));

    $this->actingAs($admin)->post(route('rental-payments.send-back', $transfer), ['reason' => 'Not in the statement.'])->assertSessionHasNoErrors();
    expect($transfer->fresh())->status->toBe('void')->sent_back_by->toBe($admin->id)->void_reason->toBe('Not in the statement.');
    ($this->page)()->assertInertia(fn (Assert $page) => $page
        ->has('incoming.bankReceipts', 0)
        ->missing('incoming.sentBack')
        ->where('incoming.rentals.0.id', $rental->id)
        ->where('incoming.rentals.0.statement.toPay', 3000)
        ->where('summary.income.transfers', 0)
        ->where('summary.cash.toCollect', 3000)
    );

    // Even one an admin records comes in as submitted, waiting to be approved.
    expect($rental->recordPayment(['paid_on' => '2026-10-17', 'amount' => 100, 'purpose' => 'rent', 'method' => 'bank_transfer'], $admin)->awaitsVerification())->toBeTrue();
});

test('each section of the page has its own permission: a camp boss only sees them unless given more', function () {
    $boss = User::factory()->create(['company_id' => $this->property->company_id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id]);
    $boss->properties()->sync([$this->property->id]);
    $admin = User::factory()->create(['company_id' => $this->property->company_id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);
    $sections = fn (User $user) => collect($this->actingAs($user)->get(route('properties.payments', $this->property))->assertOk()->inertiaProps('can'))
        ->only(['manageContractCheques', 'verifyBank', 'workUnpaidCash'])
        ->all();

    expect($sections($boss))->toEqual(['manageContractCheques' => false, 'verifyBank' => false, 'workUnpaidCash' => false])
        ->and($sections($admin))->toEqual(['manageContractCheques' => true, 'verifyBank' => true, 'workUnpaidCash' => true]);

    $boss->forceFill(['permissions' => ['properties.view', 'property_payments.view', 'property_payments.contract_cheques', 'property_payments.short_term_bank', 'cheques.status', 'rent_collections.create']])->save();

    expect($sections($boss->fresh()))->toEqual(['manageContractCheques' => true, 'verifyBank' => true, 'workUnpaidCash' => false]);

    $rental = RoomRental::factory()->forRooms(($this->room)('R-8'))->create(['client_id' => ($this->client)('Gulf Crew Services')->id, 'start_date' => '2026-10-01', 'monthly_rent' => 3000]);

    $this->actingAs($boss->fresh())
        ->post(route('properties.billing.store', $this->property), ['account' => 'rental', 'account_id' => $rental->id, 'through' => '2026-10-31', 'amount' => 500, 'method' => 'cash'])
        ->assertForbidden();
});

test('each payments out section has its own view and edit permission, and one not viewed is left out', function () {
    $job = ($this->job)('2026-10-10', ['amount' => 450, 'payment_method' => 'cash', 'paid_on' => '2026-10-10']);
    $out = fn () => ($this->page)()->inertiaProps();

    // The default: everything, for an account with every permission.
    expect($out()['can']['out']['cash'])->toBe(['view' => true, 'edit' => true]);

    $this->user->forceFill(['user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id, 'permissions' => ['properties.view', 'property_payments.view', 'out_cash.view', 'out_expenses.view', 'out_expenses.edit']])->save();
    $this->user->properties()->sync([$this->property->id]);
    $this->user = $this->user->fresh();

    $props = $out();
    expect($props['can']['out'])->toEqual([
        'agreements' => ['view' => false, 'edit' => false],
        'utilities' => ['view' => false, 'edit' => false],
        'bank' => ['view' => false, 'edit' => false],
        'cash' => ['view' => true, 'edit' => false],
        'expenses' => ['view' => true, 'edit' => true],
    ])
        ->and(collect($props['outgoing']['cashBills'])->pluck('id')->all())->toBe([$job->id])
        ->and($props['outgoing']['bankBills'])->toBe([])
        ->and($props['outgoing']['meters'])->toBe([])
        ->and($props['outgoing']['agreements'])->toBe([]);
});

test('only an admin can confirm cash received, never a camp boss even with it ticked', function () {
    $rental = RoomRental::factory()->forRooms(($this->room)('R-7'))->create(['client_id' => ($this->client)('Gulf Crew Services')->id, 'start_date' => '2026-10-01', 'monthly_rent' => 3000]);
    $cash = $rental->recordPayment(['paid_on' => '2026-10-05', 'amount' => 800, 'purpose' => 'rent', 'method' => 'cash']);

    $this->actingAs($this->user)
        ->post(route('properties.cash-handover.store', $this->property), ['receipts' => [$cash->id]])
        ->assertForbidden();

    $boss = User::factory()->create(['company_id' => $this->property->company_id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id]);
    $boss->properties()->sync([$this->property->id]);
    $boss->forceFill(['permissions' => ['properties.view', 'property_payments.view', 'property_payments.confirm_cash']])->save();

    $this->actingAs($boss)->get(route('properties.payments', $this->property))->assertOk()->assertInertia(fn (Assert $page) => $page->where('can.confirmCash', false));
    $this->actingAs($boss)
        ->post(route('properties.cash-handover.store', $this->property), ['receipts' => [$cash->id]])
        ->assertForbidden();

    expect($cash->fresh()->handed_over_at)->toBeNull();
});

test('a collected contract cheque settled by cash instead is paid on the contract, kept in the office, then handed back', function () {
    $contract = Contract::factory()->active()->create(['client_id' => ($this->client)('Al Hajar Contracting')->id, 'start_date' => '2026-08-01', 'end_date' => '2027-07-31']);
    ContractLine::factory()->create(['contract_id' => $contract->id, 'property_id' => $this->property->id, 'unit_type' => 'room', 'room_id' => ($this->room)('R-1')->id, 'monthly_rate' => 2000]);
    $cheque = Cheque::factory()->forAgreement($contract)->held()->create(['sequence' => 3, 'cheque_date' => '2026-10-01', 'amount' => 2000, 'cheque_number' => '771204']);
    $pending = Cheque::factory()->forAgreement($contract)->create(['sequence' => 4, 'cheque_date' => '2026-11-01', 'amount' => 2000]);

    $settle = fn (Cheque $cheque) => $this->actingAs($this->user)->post(route('cheques.settle-otherwise', $cheque), [
        'method' => 'cash',
        'date' => '2026-10-16',
        'custody' => 'office',
        'proof' => UploadedFile::fake()->image('receipt.jpg'),
    ]);

    $settle($cheque)->assertSessionHasNoErrors();
    // Only a collected or submitted cheque can be settled another way.
    $settle($pending)->assertSessionHasErrors('cheque');

    $cheque->refresh();
    expect($cheque->status)->toBe('returned')
        ->and($cheque->settled_by)->toBe('cash')
        ->and($cheque->custody)->toBe('office')
        ->and($cheque->payment)->not->toBeNull()
        ->and($cheque->payment->method)->toBe('cash')
        ->and($cheque->payment->cheque_number)->toBeNull()
        ->and((float) $cheque->payment->amount)->toBe(2000.0)
        ->and($cheque->payment->contract_id)->toBe($contract->id);
    Storage::disk(Cheque::IMAGE_DISK)->assertExists($cheque->settlement_proof_path);

    ($this->page)()->assertInertia(fn (Assert $page) => $page
        ->has('incoming.contractCheques', 0)
        ->has('incoming.settledCheques', 1)
        ->where('incoming.settledCheques.0.settlement.by', 'cash')
        ->where('incoming.settledCheques.0.settlement.custody', 'office')
        ->where('summary.cheques.received.amount', 2000)
        ->where('summary.cheques.settled.amount', 2000)
        ->where('summary.cheques.failed.amount', 0)
        ->where('summary.income.chequesSettled', 2000));

    $this->actingAs($this->user)->post(route('cheques.hand-back', $cheque), ['date' => '2026-10-17'])->assertSessionHasNoErrors();
    expect($cheque->fresh()->custody)->toBe('client')
        ->and($cheque->updates()->pluck('note')->filter()->values()->all())->toContain('Cheque handed back to the client');
    $this->actingAs($this->user)->post(route('cheques.hand-back', $cheque), ['date' => '2026-10-17'])->assertSessionHasErrors('cheque');
});

test('hides another company\'s property', function () {
    $this->actingAs(User::factory()->create(['company_id' => Property::factory()->create()->company_id]))
        ->get(route('properties.payments', $this->property))
        ->assertNotFound();
});
