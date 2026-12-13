<?php

use App\Models\Cheque;
use App\Models\Company;
use App\Models\Invoice;
use App\Models\PropertyIncome;
use App\Models\RoomRental;
use App\Models\User;
use Database\Seeders\PortfolioSeeder;
use Database\Seeders\PropertySeeder;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 10, 17)->setTime(10, 0));
    $this->seed(PortfolioSeeder::class);
    Storage::fake(Cheque::IMAGE_DISK);

    $this->admin = User::where('email', 'omar.rahman@horizonfm.test')->sole();
    $this->company = Company::findOrFail($this->admin->company_id);
    $this->room = $this->company->properties()->where('code', PropertySeeder::JEBEL_ALI)->sole()->rooms()->where('room_number', '102')->sole();
    $this->rental = fn (array $attributes = []) => RoomRental::factory()->forRooms($this->room)->create(['start_date' => '2026-08-01', 'monthly_rent' => 2400, ...$attributes]);
});

describe('short-term rentals', function () {
    test('the rental form invoices the month begun with VAT on top, and the first payment covers rent and VAT', function () {
        $this->actingAs($this->admin)->post(route('rentals.store'), [
            'client_mode' => 'new',
            'client_type' => 'company',
            'new_client' => ['name' => 'BrightPath Events L.L.C.', 'phone' => '+971 55 120 3344'],
            'property_id' => $this->room->property_id,
            'room_ids' => [$this->room->id],
            'start_date' => '2026-10-01',
            'monthly_rent' => 2000,
            'vat_rate' => 5,
            'people_count' => 1,
            'first_payment' => 'now',
            'payment_method' => 'cash',
            'payment_front_image' => UploadedFile::fake()->image('receipt.jpg'),
        ])->assertSessionHasNoErrors();

        $rental = RoomRental::query()->latest('id')->sole();
        $invoice = $rental->invoices()->sole();

        expect($invoice->kind)->toBe('rental')
            ->and($invoice->client_id)->toBe($rental->client_id)
            ->and([$invoice->period_start->toDateString(), $invoice->period_end->toDateString(), $invoice->due_date->toDateString()])->toBe(['2026-10-01', '2026-10-31', '2026-10-06'])
            ->and([(float) $invoice->subtotal, (float) $invoice->vat_amount, (float) $invoice->total])->toBe([2000.0, 100.0, 2100.0])
            ->and((float) $rental->payments()->sole()->amount)->toBe(2100.0)
            ->and($invoice->status)->toBe('paid')
            ->and($rental->rentStanding()['arrears'])->toBe(0.0);
    });

    test('each month is invoiced by itself as it begins, and rent receipts pay the oldest first', function () {
        $rental = ($this->rental)();

        $this->artisan('invoices:issue')->assertSuccessful();
        $rental->recordPayment(['paid_on' => '2026-10-17', 'amount' => 3000, 'purpose' => 'rent', 'method' => 'cash']);

        expect($rental->invoices()->orderBy('period_start')->get()->map(fn (Invoice $invoice) => [$invoice->period_start->toDateString(), $invoice->status, (float) $invoice->amount_paid])->all())
            ->toBe([['2026-08-01', 'paid', 2400.0], ['2026-09-01', 'partially_paid', 600.0], ['2026-10-01', 'issued', 0.0]]);

        $this->travelTo(now()->setDate(2026, 11, 1));
        $this->artisan('invoices:issue')->assertSuccessful();

        expect($rental->invoices()->count())->toBe(4);

        $rental->payments()->sole()->void(today(), 'Entered by mistake.');

        expect($rental->invoices()->pluck('status')->unique()->all())->toBe(['issued']);
    });

    test('moving out voids the months past it and invoices the last month for its days', function () {
        $rental = ($this->rental)();
        $rental->syncInvoices();

        $rental->end(now()->setDate(2026, 10, 16));

        $open = $rental->invoices()->whereNot('status', 'void')->orderBy('period_start')->get();

        expect($rental->invoices()->where('status', 'void')->count())->toBe(1)
            ->and($open->map(fn (Invoice $invoice) => [$invoice->period_end->toDateString(), (float) $invoice->total])->all())
            ->toBe([['2026-08-31', 2400.0], ['2026-09-30', 2400.0], ['2026-10-15', round(2400 * 15 / 31, 2)]])
            ->and(round($open->sum(fn (Invoice $invoice) => $invoice->balance()), 2))->toBe($rental->rentStanding()['arrears']);
    });
});

describe('one-off charges', function () {
    test('property income is invoiced as paid to whoever paid it, and voided when cancelled', function () {
        $income = PropertyIncome::factory()->create(['property_id' => $this->room->property_id, 'received_from' => 'Ali Hassan', 'amount' => 600]);
        $invoice = $income->openInvoice();

        expect([$invoice->kind, $invoice->client_id, $invoice->bill_to, $invoice->property_id, (float) $invoice->total, $invoice->status])
            ->toBe(['property_income', null, 'Ali Hassan', $this->room->property_id, 600.0, 'paid']);

        $income->update(['amount' => 650]);

        expect($invoice->refresh()->status)->toBe('void')
            ->and((float) $income->openInvoice()->total)->toBe(650.0);

        $income->cancel();

        expect($income->openInvoice())->toBeNull();
    });

    test('a commission or deposit is invoiced to the agreement client, paid once received and voided when removed', function (string $kind) {
        $rental = ($this->rental)();
        $model = Relation::getMorphedModel($kind);
        $record = $model::factory()->forAgreement($rental, $rental->property_id)->pending()->create(['amount' => 1200]);
        $invoice = $record->openInvoice();

        expect([$invoice->kind, $invoice->client_id, (float) $invoice->total, $invoice->status])->toBe([$record->getMorphClass(), $rental->client_id, 1200.0, 'issued']);

        $record->receive(today(), ['method' => 'cash']);

        expect($invoice->refresh()->status)->toBe('paid');

        $record->discard();

        expect($invoice->refresh()->status)->toBe('void');
    })->with(['commission', 'deposit']);
});

describe('invoices page and money figures', function () {
    test('lists every kind and filters by kind, while balances and the payment form keep to contract invoices', function () {
        $rental = ($this->rental)();
        $rental->syncInvoices();
        $openRent = $rental->invoices()->oldest('period_start')->first();

        $this->actingAs($this->admin)
            ->get(route('invoices.index', ['kind' => ['rental']]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('invoices.total', 3)
                ->where('invoices.data.0.source.number', $rental->rental_number)
                ->where('summary.outstanding', 7200)
            );

        expect($rental->client->outstandingBalance())->toBe(0.0);

        $this->actingAs($this->admin)->post(route('payments.store'), [
            'client_id' => $rental->client_id,
            'received_on' => '2026-10-17',
            'amount' => 2400,
            'method' => 'cash',
            'allocations' => [['invoice_id' => $openRent->id, 'amount' => 2400]],
        ])->assertSessionHasErrors('allocations.0.invoice_id');

        $this->actingAs($this->admin)->post(route('invoices.void', $openRent))->assertSessionHasErrors('invoice');
    });
});
