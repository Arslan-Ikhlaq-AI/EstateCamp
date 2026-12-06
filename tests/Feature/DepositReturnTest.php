<?php

use App\Models\Apartment;
use App\Models\Cheque;
use App\Models\Client;
use App\Models\Commission;
use App\Models\Contract;
use App\Models\Deposit;
use App\Models\Payment;
use App\Models\Property;
use App\Models\RentalPayment;
use App\Models\Room;
use App\Models\RoomRental;
use App\Models\Settlement;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(10, 0));
    Storage::fake(Cheque::IMAGE_DISK);

    $this->property = Property::factory()->create(['name' => 'Al Quoz Camp']);
    $this->companyId = $this->property->company_id;
    $this->user = User::factory()->create(['company_id' => $this->companyId]);
    $this->client = Client::factory()->create(['company_id' => $this->companyId, 'name' => 'Al Hajar Contracting']);
    $this->apartment = Apartment::factory()->create(['property_id' => $this->property->id]);
    $this->room = Room::factory()->create(['property_id' => $this->property->id]);
});

/**
 * A year's contract for one apartment at 4,000 a month, paid by twelve
 * monthly cheques, with a deposit of `$deposit` paid in cash.
 */
function contractWithDeposit(float $deposit = 4000): Contract
{
    test()->actingAs(test()->user)->post(route('contracts.store'), [
        'client_mode' => 'existing',
        'client_id' => test()->client->id,
        'start_date' => '2026-11-01',
        'end_date' => '2027-10-31',
        'payments_per_year' => 12,
        'payment_terms_days' => 7,
        'monthly_rent' => 4000,
        'people_count' => 2,
        'lines' => [['unit_type' => 'apartment', 'property_id' => test()->property->id, 'apartment_id' => test()->apartment->id]],
        'security_deposit' => $deposit,
        'deposit_payment' => 'cash',
        ...proofPhotos('deposit'),
    ])->assertSessionHasNoErrors();

    return Contract::query()->sole();
}

/**
 * A short-term rental of one room at 2,000 a month from 1 October, with a
 * deposit of 2,000 paid in cash.
 */
function rentalWithDeposit(): RoomRental
{
    test()->actingAs(test()->user)->post(route('rentals.store'), [
        'client_mode' => 'existing',
        'client_id' => test()->client->id,
        'property_id' => test()->property->id,
        'room_ids' => [test()->room->id],
        'start_date' => '2026-10-01',
        'monthly_rent' => 2000,
        'people_count' => 2,
        'first_payment' => 'later',
        'security_deposit' => 2000,
        'deposit_payment' => 'cash',
        ...proofPhotos('deposit'),
    ])->assertSessionHasNoErrors();

    return RoomRental::query()->sole();
}

/**
 * The contract's rent cheque at `$sequence` in its schedule.
 */
function rentCheque(Contract $contract, int $sequence): Cheque
{
    return $contract->cheques()->where('purpose', 'rent')->where('sequence', $sequence)->sole();
}

describe('giving a deposit back', function () {
    test('saves who it went to, how, and the photo of the receipt the client signed', function () {
        $deposit = contractWithDeposit()->deposit()->sole();

        $this->actingAs($this->user)
            ->post(route('deposits.settlements.store', $deposit), [
                'type' => 'paid',
                'settled_on' => '2026-10-17',
                'amount' => 4000,
                'paid_to' => 'Al Hajar Contracting',
                'method' => 'cash',
                'front_image' => UploadedFile::fake()->image('signed.jpg'),
            ])
            ->assertSessionHasNoErrors();

        $settlement = $deposit->settlements()->sole();

        expect($settlement->type)->toBe('paid')
            ->and($settlement->method)->toBe('cash')
            ->and($deposit->refresh()->standing())->toBe('settled')
            ->and(Payment::query()->count())->toBe(0);
        Storage::disk(Cheque::IMAGE_DISK)->assertExists($settlement->front_image_path);
    });

    test('asks for proof, unlike money paid out of a commission', function (string $method, string $message) {
        $deposit = contractWithDeposit()->deposit()->sole();

        $this->actingAs($this->user)
            ->post(route('deposits.settlements.store', $deposit), ['type' => 'paid', 'settled_on' => '2026-10-17', 'amount' => 1000, 'paid_to' => 'Al Hajar Contracting', 'method' => $method])
            ->assertSessionHasErrors(['front_image' => $message]);

        expect($deposit->settlements()->count())->toBe(0);
    })->with([
        'cash' => ['cash', 'Add a photo of the receipt the tenant signed.'],
        'transfer' => ['bank_transfer', 'Add a screenshot of the transfer.'],
        'cheque' => ['cheque', 'Add a photo of the cheque.'],
    ]);

    test('serves its photo within the company only', function () {
        $deposit = contractWithDeposit()->deposit()->sole();
        $settlement = $deposit->settle(['settled_on' => '2026-10-17', 'amount' => 4000, 'paid_to' => 'Al Hajar Contracting', 'method' => 'cash', 'front_image' => UploadedFile::fake()->image('signed.jpg')]);
        $address = ['record' => $deposit->id, 'settlement' => $settlement->id, 'side' => 'front'];

        $this->actingAs($this->user)->get(route('deposits.settlements.proof', $address))->assertOk();
        $this->actingAs(User::factory()->create())->get(route('deposits.settlements.proof', $address))->assertNotFound();
    });
});

describe('keeping some of a deposit', function () {
    test('takes the amount and why out of what is held, without making it income', function () {
        $deposit = contractWithDeposit()->deposit()->sole();

        $this->actingAs($this->user)
            ->post(route('deposits.settlements.store', $deposit), [
                'type' => 'kept',
                'settled_on' => '2026-10-17',
                'amount' => 750,
                'reason' => 'damage',
                'notes' => 'Broken window',
                'front_image' => UploadedFile::fake()->image('window.jpg'),
            ])
            ->assertSessionHasNoErrors();

        $settlement = $deposit->settlements()->sole();

        expect($settlement->only(['type', 'reason', 'method', 'paid_to']))->toBe(['type' => 'kept', 'reason' => 'damage', 'method' => null, 'paid_to' => null])
            ->and($deposit->refresh()->remaining())->toBe(3250.0)
            ->and(Payment::query()->count())->toBe(0);
    });

    test('needs a reason, and says what for when the reason is other', function (array $input, string $field) {
        $deposit = contractWithDeposit()->deposit()->sole();

        $this->actingAs($this->user)
            ->post(route('deposits.settlements.store', $deposit), ['type' => 'kept', 'settled_on' => '2026-10-17', 'amount' => 100, ...$input])
            ->assertSessionHasErrors($field);
    })->with([
        'no reason' => [['reason' => ''], 'reason'],
        'other with nothing said' => [['reason' => 'other', 'notes' => ''], 'notes'],
    ]);

    test('is only for deposits', function () {
        $commission = Commission::factory()->create(['client_id' => $this->client->id, 'property_id' => $this->property->id, 'amount' => 1000, 'received_on' => '2026-10-10']);

        $this->actingAs($this->user)
            ->post(route('commissions.settlements.store', $commission), ['type' => 'kept', 'settled_on' => '2026-10-17', 'amount' => 100, 'reason' => 'damage'])
            ->assertSessionHasErrors('type');

        expect($commission->settlements()->count())->toBe(0);
    });
});

describe('using a contract deposit for the last payment', function () {
    test('stands in for the last cheque and becomes a payment from the deposit', function () {
        $contract = contractWithDeposit(4000);
        $deposit = $contract->deposit()->sole();

        $this->actingAs($this->user)
            ->post(route('deposits.use-for-rent', $deposit), ['settled_on' => '2026-10-17', 'amount' => 4000])
            ->assertSessionHasNoErrors();

        $settlement = $deposit->settlements()->sole();
        $payment = Payment::query()->sole();

        expect(rentCheque($contract, 12)->status)->toBe('cancelled')
            ->and(rentCheque($contract, 11)->status)->toBe('pending')
            ->and($settlement->type)->toBe('rent')
            ->and($settlement->payment_id)->toBe($payment->id)
            ->and($payment->method)->toBe(Payment::FROM_DEPOSIT)
            ->and((float) $payment->amount)->toBe(4000.0)
            ->and($payment->contract_id)->toBe($contract->id)
            ->and($deposit->refresh()->standing())->toBe('settled');
    });

    test('lowers the cheque it covers in part, and hands back one in hand it covers in full', function () {
        $contract = contractWithDeposit(6000);
        rentCheque($contract, 12)->forceFill(['status' => 'received', 'cheque_number' => '000112', 'bank_name' => 'Emirates NBD'])->save();

        $this->actingAs($this->user)
            ->post(route('deposits.use-for-rent', $contract->deposit()->sole()), ['settled_on' => '2026-10-17', 'amount' => 6000])
            ->assertSessionHasNoErrors();

        expect(rentCheque($contract, 12)->status)->toBe('returned')
            ->and(rentCheque($contract, 11)->status)->toBe('pending')
            ->and((float) rentCheque($contract, 11)->amount)->toBe(2000.0)
            ->and(rentCheque($contract, 11)->notes)->toContain('Paid 2,000.00 from deposit');
    });

    test('settles the last invoice once it is issued', function () {
        $contract = contractWithDeposit(4000);
        $this->travelTo(CarbonImmutable::parse('2027-10-05 10:00'));

        $this->actingAs($this->user)
            ->post(route('deposits.use-for-rent', $contract->deposit()->sole()), ['settled_on' => '2027-10-05', 'amount' => 4000])
            ->assertSessionHasNoErrors();

        $last = $contract->invoices()->latest('period_start')->first();

        expect($last->period_start->toDateString())->toBe('2027-10-01')
            ->and($last->status)->toBe('paid')
            ->and($contract->invoices()->where('status', 'paid')->count())->toBe(1);
    });

    test('will not go past the cheques still to come', function () {
        $contract = contractWithDeposit(4000);
        $contract->cheques()->where('sequence', '<', 12)->update(['status' => 'cleared']);

        $this->actingAs($this->user)
            ->post(route('deposits.use-for-rent', $contract->deposit()->sole()), ['settled_on' => '2026-10-17', 'amount' => 4000.01])
            ->assertSessionHasErrors('amount');

        rentCheque($contract, 12)->forceFill(['status' => 'cleared'])->save();

        $this->actingAs($this->user)
            ->post(route('deposits.use-for-rent', $contract->deposit()->sole()), ['settled_on' => '2026-10-17', 'amount' => 100])
            ->assertSessionHasErrors(['amount' => 'No cheques are left to pay on this contract, so the deposit cannot go to rent.']);

        expect(Payment::query()->count())->toBe(0);
    });

    test('keeps the lowered cheques when the contract is saved again', function () {
        $contract = contractWithDeposit(6000);
        $contract->deposit()->sole()->useForRent(today(), 6000, by: $this->user);

        expect($contract->refresh()->syncCheques())->toBeFalse()
            ->and((float) rentCheque($contract, 11)->amount)->toBe(2000.0)
            ->and(rentCheque($contract, 12)->status)->toBe('cancelled');
    });

    test('undoing it puts the cheques back and takes the payment away', function () {
        $contract = contractWithDeposit(6000);
        $deposit = $contract->deposit()->sole();
        rentCheque($contract, 12)->forceFill(['status' => 'received', 'cheque_number' => '000112', 'bank_name' => 'Emirates NBD'])->save();
        $before = rentCheque($contract, 12)->only(['status', 'cheque_status_id', 'handed_over_on']);
        $settlement = $deposit->useForRent(today(), 6000, by: $this->user);

        $this->actingAs($this->user)
            ->delete(route('deposits.settlements.destroy', ['record' => $deposit->id, 'settlement' => $settlement->id]))
            ->assertSessionHasNoErrors();

        expect(rentCheque($contract, 12)->only(['status', 'cheque_status_id', 'handed_over_on']))->toEqual($before)
            ->and((float) rentCheque($contract, 11)->amount)->toBe(4000.0)
            ->and(rentCheque($contract, 11)->notes)->toBeNull()
            ->and(Payment::query()->count())->toBe(0)
            ->and(Settlement::query()->count())->toBe(0)
            ->and($deposit->refresh()->remaining())->toBe(6000.0);
    });

    test('cannot be undone once a cheque it lowered has gone to the bank', function () {
        $contract = contractWithDeposit(6000);
        $deposit = $contract->deposit()->sole();
        $settlement = $deposit->useForRent(today(), 6000, by: $this->user);
        rentCheque($contract, 11)->forceFill(['status' => 'deposited'])->save();

        $this->actingAs($this->user)
            ->delete(route('deposits.settlements.destroy', ['record' => $deposit->id, 'settlement' => $settlement->id]))
            ->assertSessionHasErrors('settlement');

        expect($deposit->settlements()->count())->toBe(1)
            ->and(Payment::query()->count())->toBe(1);
    });
});

describe('using a short-term rental deposit for rent', function () {
    test('becomes a rent receipt from the deposit, which undoing voids', function () {
        $rental = rentalWithDeposit();
        $deposit = $rental->deposit()->sole();

        $this->actingAs($this->user)
            ->post(route('deposits.use-for-rent', $deposit), ['settled_on' => '2026-10-17', 'amount' => 2000])
            ->assertSessionHasNoErrors();

        $receipt = RentalPayment::query()->sole();

        expect($receipt->only(['purpose', 'method', 'status']))->toBe(['purpose' => 'rent', 'method' => Payment::FROM_DEPOSIT, 'status' => 'cleared'])
            ->and($rental->refresh()->rentStanding()['arrears'])->toBe(0.0)
            ->and($deposit->settlements()->sole()->rental_payment_id)->toBe($receipt->id);

        $this->actingAs($this->user)
            ->delete(route('deposits.settlements.destroy', ['record' => $deposit->id, 'settlement' => $deposit->settlements()->sole()->id]))
            ->assertSessionHasNoErrors();

        expect($receipt->refresh()->status)->toBe('void')
            ->and($deposit->refresh()->remaining())->toBe(2000.0);
    });

    test('pays no more than the rent owed once the tenant has moved out', function () {
        $rental = rentalWithDeposit();
        $rental->end(CarbonImmutable::parse('2026-10-16'));
        $owed = $rental->refresh()->rentStanding()['arrears'];

        $this->actingAs($this->user)
            ->post(route('deposits.use-for-rent', $rental->deposit()->sole()), ['settled_on' => '2026-10-17', 'amount' => $owed + 1])
            ->assertSessionHasErrors('amount');

        $this->actingAs($this->user)
            ->post(route('deposits.use-for-rent', $rental->deposit()->sole()), ['settled_on' => '2026-10-17', 'amount' => $owed])
            ->assertSessionHasNoErrors();

        expect($rental->refresh()->rentStanding()['arrears'])->toBe(0.0)
            ->and($rental->deposit()->sole()->remaining())->toBe(round(2000 - $owed, 2));
    });
});

test('a rental moving out hands the deposit back only with proof', function () {
    $rental = rentalWithDeposit();

    $this->actingAs($this->user)
        ->post(route('rentals.end', $rental), ['moved_out_on' => '2026-10-17', 'deposit_refunded' => 2000, 'deposit_refund_method' => 'bank_transfer'])
        ->assertSessionHasErrors(['deposit_refund_front' => 'Add a screenshot of the transfer.']);

    expect($rental->refresh()->status)->toBe('active');
});

test('the deposits list says when each agreement ends and what the deposit can pay', function () {
    $contract = contractWithDeposit(6000);

    $this->actingAs($this->user)
        ->get(route('deposits.index'))
        ->assertInertia(fn ($page) => $page
            ->where('records.data.0.agreement.endsOn', '2027-10-31')
            ->where('records.data.0.agreement.isOver', false)
            ->where('records.data.0.rentUse.max', 6000)
            ->where('records.data.0.rentUse.cheques.0.sequence', 12)
            ->has('records.data.0.rentUse.cheques', 12)
        );
});
