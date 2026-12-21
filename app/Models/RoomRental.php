<?php

namespace App\Models;

use App\Models\Concerns\HasBillingStatement;
use App\Models\Concerns\HasDocumentNumber;
use App\Models\Concerns\HasExtraPayments;
use App\Models\Concerns\HasVat;
use App\Models\Concerns\LimitedToCamps;
use App\Models\Concerns\SharesRentEvenly;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Database\Factories\RoomRentalFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * A short-term rental: a company or a person taking one or more whole rooms,
 * apartments or shops of a property, straight from the company without a contract.
 * It has a start date and a monthly rent but no term: it runs, and goes on
 * being charged month after month, until it is ended. It says how many
 * people live under it (`people_count`), and occupants can be put on it
 * up to that number. Nobody checks in and nothing is invoiced.
 *
 * Rent falls due monthly from the start date, a month in advance: each
 * month that has begun is owed, and a month cut short by moving out is
 * charged for its days. Payments are receipts (RentalPayments) for rent or
 * another charge; a cheque from the tenant waits in the cheque register and
 * becomes a receipt when it clears. Paying more than is owed is credit that
 * comes off the next months. Rent still owed GRACE_DAYS after its month
 * began is overdue. The commission and security deposit are extra payments,
 * kept apart from the rent and its receipts.
 *
 * Each month of rent is invoiced by itself as it begins (syncInvoices()),
 * with the rental's VAT; rent owed is the rent with its VAT. Rent receipts
 * pay the invoices oldest month first.
 *
 * The end_date column is left from when rentals had a term and is not read.
 */
#[Fillable([
    'monthly_rent',
    'vat_rate',
    'people_count',
    'security_deposit',
    'start_date',
    'notes',
])]
class RoomRental extends Model
{
    /** @use HasFactory<RoomRentalFactory> */
    use HasBillingStatement, HasDocumentNumber, HasExtraPayments, HasFactory, HasVat, LimitedToCamps, SharesRentEvenly;

    public const NUMBER_PREFIX = 'RNT';

    public const NUMBER_COLUMN = 'rental_number';

    public const STATUSES = ['active', 'ended'];

    /**
     * The kinds of unit a rental can hold, each a relation of its own.
     */
    public const UNIT_KINDS = ['rooms', 'apartments', 'shops'];

    /**
     * How the rent stands today: nothing owed, owed but within the grace
     * days, or overdue.
     */
    public const STANDINGS = ['paid_up', 'due', 'overdue'];

    public const PAYMENT_METHODS = ['cash', 'bank_transfer', 'card', 'cheque'];

    public const REFUND_METHODS = ['cash', 'bank_transfer', 'cheque'];

    /**
     * How the first month can be paid on the rental form. A transfer or cash
     * is a receipt straight away; a cheque goes to the cheque register, in hand.
     */
    public const FIRST_PAYMENT_METHODS = ['bank_transfer', 'cash', 'cheque'];

    /**
     * Days after a month's rent falls due before it counts as overdue.
     */
    public const GRACE_DAYS = 5;

    /**
     * How far ahead the schedule is followed to work out what advance
     * payments cover on a rental still running.
     */
    private const OPEN_ENDED_HORIZON_YEARS = 3;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'start_date' => 'date',
            'moved_out_on' => 'date',
            'monthly_rent' => 'decimal:2',
            'vat_rate' => 'decimal:2',
            'security_deposit' => 'decimal:2',
            'people_count' => 'integer',
        ];
    }

    public function isActive(): bool
    {
        return $this->status === 'active';
    }

    /**
     * A rental runs until it is ended, so it has no total rent: a commission
     * percentage is taken of the monthly rent.
     */
    public function commissionBase(): float
    {
        return round((float) $this->monthly_rent, 2);
    }

    public function extraPaymentPropertyId(): ?int
    {
        return $this->property_id;
    }

    /**
     * The last night the tenant is charged for: the day before they moved
     * out. Null while the rental runs, as it goes on until it is ended.
     */
    public function lastDay(): ?CarbonImmutable
    {
        return $this->moved_out_on?->toImmutable()->subDay();
    }

    /**
     * What a whole month costs: the rent with its VAT.
     */
    public function monthlyCharge(): float
    {
        $rent = round((float) $this->monthly_rent, 2);

        return round($rent + $this->vatOn($rent), 2);
    }

    /**
     * The VAT on `$rent` at the rental's rate.
     */
    public function vatOn(float $rent): float
    {
        return round($rent * (float) $this->vat_rate / 100, 2);
    }

    /**
     * The monthly rent periods from the start date, each with what it
     * costs, that begin on or before `$through`. A month cut short by
     * moving out is charged for its share of days. `amount` is what is
     * owed: the `rent` with its `vat`.
     *
     * @return list<array{start: CarbonImmutable, end: CarbonImmutable, rent: float, vat: float, amount: float}>
     */
    public function rentPeriods(CarbonInterface $through): array
    {
        $through = CarbonImmutable::parse($through)->startOfDay();
        $lastDay = $this->lastDay();
        $until = $lastDay === null || $lastDay->gt($through) ? $through->addMonthsNoOverflow(1) : $lastDay;

        if ($lastDay !== null && $until->gt($lastDay)) {
            $until = $lastDay;
        }

        $rent = (float) $this->monthly_rent;
        $periods = [];

        foreach (Cheque::periods($this->start_date, $until, 1) as [$from, $to]) {
            if ($from->gt($through)) {
                break;
            }

            $fullEnd = $from->addMonthsNoOverflow(1)->subDay();
            $amount = $to->equalTo($fullEnd) ? round($rent, 2) : round($rent * ($from->diffInDays($to) + 1) / ($from->diffInDays($fullEnd) + 1), 2);
            $vat = $this->vatOn($amount);

            $periods[] = ['start' => $from, 'end' => $to, 'rent' => $amount, 'vat' => $vat, 'amount' => round($amount + $vat, 2)];
        }

        return $periods;
    }

    /**
     * Each year begun since the rental started, twelve months of rent or
     * fewer when the renter has moved out. A running rental counts the
     * whole of its current year.
     *
     * @return list<array{start: CarbonImmutable, end: CarbonImmutable, base: float, on_top: float}>
     */
    protected function vatYears(): array
    {
        $start = $this->start_date->toImmutable();
        $begun = $start->gt(today()) ? 1 : intdiv((int) $start->diffInMonths(today()), 12) + 1;
        $months = array_slice($this->rentPeriods($start->addMonthsNoOverflow(12 * $begun)->subDay()), 0, 12 * $begun);

        return array_map(fn (array $year) => [
            'start' => $year[0]['start'],
            'end' => end($year)['end'],
            'base' => round(array_sum(array_column($year, 'rent')), 2),
            'on_top' => round(array_sum(array_column($year, 'vat')), 2),
        ], array_chunk($months, 12));
    }

    protected function vatCounts(): bool
    {
        return true;
    }

    /**
     * Rent owed for every month begun by `$on` (today by default).
     */
    public function rentDue(?CarbonInterface $on = null): float
    {
        return round(array_sum(array_column($this->rentPeriods($on ?? today()), 'amount')), 2);
    }

    /**
     * What has been paid for `$purpose` (rent or other), leaving out voided
     * receipts. Uses a loaded `{purpose}_paid` sum when present.
     */
    public function paidFor(string $purpose): float
    {
        $loaded = $this->getAttribute("{$purpose}_paid");

        if ($loaded !== null) {
            return round((float) $loaded, 2);
        }

        return round((float) $this->payments()->where('status', 'cleared')->where('purpose', $purpose)->sum('amount'), 2);
    }

    /**
     * The months of rent fallen due by `$on` (today by default) and not yet
     * paid, oldest first, each with the day it fell due and what is left of
     * it. Payments settle the oldest months first, so together they come to
     * the arrears.
     *
     * @return list<array{dueOn: CarbonImmutable, amount: float}>
     */
    public function unpaidRent(?CarbonInterface $on = null): array
    {
        $remaining = $this->paidFor('rent');
        $unpaid = [];

        foreach ($this->rentPeriods($on ?? today()) as $period) {
            $settled = min($remaining, $period['amount']);
            $remaining = round($remaining - $settled, 2);
            $owed = round($period['amount'] - $settled, 2);

            if ($owed > 0) {
                $unpaid[] = ['dueOn' => $period['start'], 'amount' => $owed];
            }
        }

        return $unpaid;
    }

    /**
     * The months of rent that matter from `$from` to `$to`, oldest first:
     * those from before still unpaid, those in the period, those after it
     * already paid for, and the next one to pay. Payments settle the oldest
     * months first. `credit` is the part of a month paid before it began,
     * and a month paid wholly that way reads as `credit`: nothing was left
     * to charge when it came.
     *
     * @return list<array{start: string, end: string, amount: float, paid: float, credit: float, left: float, status: string}>
     */
    public function rentMonths(CarbonInterface $from, CarbonInterface $to): array
    {
        $from = CarbonImmutable::parse($from)->startOfDay();
        $to = CarbonImmutable::parse($to)->startOfDay();
        $receipts = $this->billingPayments();
        $months = [];

        foreach ($this->rentPeriods($this->lastDay() ?? $to->addYears(self::OPEN_ENDED_HORIZON_YEARS)) as $period) {
            $paid = 0.0;
            $credit = 0.0;

            while ($receipts !== [] && $paid < $period['amount'] - 0.005) {
                $taken = round(min($receipts[0]['amount'], $period['amount'] - $paid), 2);
                $paid = round($paid + $taken, 2);
                $credit = round($credit + ($receipts[0]['paidOn']->lt($period['start']) ? $taken : 0), 2);
                $receipts[0]['amount'] = round($receipts[0]['amount'] - $taken, 2);

                if ($receipts[0]['amount'] <= 0) {
                    array_shift($receipts);
                }
            }

            $left = round($period['amount'] - $paid, 2);
            $isUpcoming = $period['start']->gt($to);

            if ($left > 0 || $period['end']->gte($from)) {
                $months[] = [
                    'start' => $period['start']->toDateString(),
                    'end' => $period['end']->toDateString(),
                    'amount' => $period['amount'],
                    'paid' => $paid,
                    'credit' => $credit,
                    'left' => $left,
                    'status' => match (true) {
                        $left <= 0 => $credit >= $period['amount'] ? 'credit' : 'paid',
                        $isUpcoming => 'upcoming',
                        $paid > 0 => 'partial',
                        default => 'unpaid',
                    },
                ];
            }

            if ($isUpcoming && $left > 0) {
                break;
            }
        }

        return $months;
    }

    /**
     * Where the rent stands on `$on` (today by default): what has fallen
     * due and been paid, the balance (negative when paid in advance), the
     * last day the payments cover, the next day rent falls due and how
     * much of it is still to pay, and whether it is paid up, due or overdue.
     *
     * @return array{due: float, paid: float, balance: float, arrears: float, paidThrough: ?CarbonImmutable, nextDue: ?CarbonImmutable, nextDueAmount: float, standing: string, overdueDays: int}
     */
    public function rentStanding(?CarbonInterface $on = null): array
    {
        $on = CarbonImmutable::parse($on ?? today())->startOfDay();
        $due = $this->rentDue($on);
        $paid = $this->paidFor('rent');
        $remaining = $paid;
        $paidThrough = null;
        $nextDue = null;
        $nextDueAmount = 0.0;

        foreach ($this->rentPeriods($this->lastDay() ?? $on->addYears(self::OPEN_ENDED_HORIZON_YEARS)) as $period) {
            if ($remaining + 0.005 >= $period['amount']) {
                $remaining = round($remaining - $period['amount'], 2);
                $paidThrough = $period['end'];

                continue;
            }

            $nextDue = $period['start'];
            $nextDueAmount = round($period['amount'] - $remaining, 2);

            break;
        }

        $arrears = round(max(0, $due - $paid), 2);
        $overdueDays = $arrears > 0 && $nextDue ? max(0, (int) $nextDue->diffInDays($on, false)) : 0;

        return [
            'due' => $due,
            'paid' => $paid,
            'balance' => round($due - $paid, 2),
            'arrears' => $arrears,
            'paidThrough' => $paidThrough,
            'nextDue' => $nextDue,
            'nextDueAmount' => $nextDueAmount,
            'standing' => match (true) {
                $arrears <= 0 => 'paid_up',
                $overdueDays > self::GRACE_DAYS => 'overdue',
                default => 'due',
            },
            'overdueDays' => $overdueDays,
        ];
    }

    /**
     * The deposit agreed, paid, still to collect, handed back (not counting
     * what was used for rent or kept) and still held.
     *
     * @return array{agreed: float, paid: float, toCollect: float, refunded: float, held: float}
     */
    public function depositStanding(): array
    {
        $deposit = $this->deposit()->first();

        return [
            'agreed' => round((float) $this->security_deposit, 2),
            'paid' => $deposit?->status === 'received' ? (float) $deposit->amount : 0.0,
            'toCollect' => $deposit?->status === 'pending' ? (float) $deposit->amount : 0.0,
            'refunded' => $deposit ? round((float) $deposit->settlements()->where('type', 'paid')->sum('amount'), 2) : 0.0,
            'held' => (float) $deposit?->remaining(),
        ];
    }

    /**
     * The months a rent payment of `$amount` pays for, after what has
     * already been paid: from the first month not yet fully paid to the
     * last month the payment reaches. Null when there is no month left to pay.
     *
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}|null
     */
    public function coverageFor(float $amount): ?array
    {
        $before = $this->paidFor('rent');
        $after = $before + $amount;
        $from = null;
        $to = null;
        $running = 0.0;

        foreach ($this->rentPeriods($this->lastDay() ?? today()->addYears(self::OPEN_ENDED_HORIZON_YEARS)) as $period) {
            $periodStart = $running;
            $running = round($running + $period['amount'], 2);

            if ($running <= $before + 0.005) {
                continue;
            }

            $from ??= $period['start'];

            if ($periodStart < $after - 0.005) {
                $to = $period['end'];
            }

            if ($running >= $after - 0.005) {
                break;
            }
        }

        return $from && $to ? [$from, $to] : null;
    }

    /**
     * The company's bill: the rent of each month begun by `$through`,
     * falling due on its first day, for all the rental's units together.
     * The deposit is collected on its own.
     *
     * @return list<array{key: string, type: string, id: ?int, number: ?string, start: CarbonImmutable, end: CarbonImmutable, chargedOn: CarbonImmutable, amount: float, isPlanned: bool}>
     */
    public function billingCharges(CarbonInterface $through): array
    {
        return array_map(fn (array $period) => [
            'key' => 'rent-'.$period['start']->toDateString(),
            'type' => 'rent',
            'id' => null,
            'number' => null,
            'start' => $period['start'],
            'end' => $period['end'],
            'chargedOn' => $period['start'],
            'amount' => $period['amount'],
            'isPlanned' => false,
        ], $this->rentPeriods($through));
    }

    /**
     * The rent receipts not voided, and the rent cheques submitted to the
     * bank and not yet cleared: a submitted cheque pays the bill like a
     * submitted transfer, and is owed again if it bounces or is cancelled
     * (a cleared one is a receipt already). Uses loaded `payments` and
     * `cheques` when present.
     *
     * @return list<array{key: string, id: int, number: string, paidOn: CarbonImmutable, method: string, amount: float}>
     */
    public function billingPayments(): array
    {
        $receipts = ($this->relationLoaded('payments') ? $this->payments : $this->payments()->get())
            ->filter(fn (RentalPayment $payment) => $payment->status === 'cleared' && $payment->purpose === 'rent')
            ->map(fn (RentalPayment $payment) => [
                'key' => "receipt-{$payment->id}",
                'id' => $payment->id,
                'number' => $payment->receipt_number,
                'paidOn' => $payment->paid_on->toImmutable(),
                'method' => $payment->method,
                'amount' => (float) $payment->amount,
            ]);
        $submitted = ($this->relationLoaded('cheques') ? $this->cheques : $this->cheques()->get())
            ->filter(fn (Cheque $cheque) => $cheque->status === 'deposited' && $cheque->purpose === 'rent')
            ->map(fn (Cheque $cheque) => [
                'key' => "cheque-{$cheque->id}",
                'id' => $cheque->id,
                'number' => "Cheque {$cheque->cheque_number}",
                'paidOn' => CarbonImmutable::parse($cheque->deposited_on ?? $cheque->cheque_date)->startOfDay(),
                'method' => 'cheque',
                'amount' => (float) $cheque->amount,
            ]);

        return $receipts->concat($submitted)
            ->sortBy([['paidOn', 'asc'], ['id', 'asc']])
            ->values()
            ->all();
    }

    /**
     * Bills run to the last night the company is charged for; a rental
     * still running has no last day.
     */
    protected function lastBillingDay(): ?CarbonInterface
    {
        return $this->lastDay();
    }

    /**
     * A rent receipt, dated today unless `$details` says when it was paid,
     * with any reference, note and proof photo. Paying more than is due
     * pays the coming months ahead.
     */
    protected function recordCollection(float $amount, CarbonInterface $through, string $method, ?User $by, array $details = []): RentalPayment
    {
        $this->unsetRelation('payments');

        return $this->recordPayment([
            'paid_on' => $details['paid_on'] ?? today(),
            'amount' => $amount,
            'purpose' => 'rent',
            'method' => $method,
            'reference' => $details['reference'] ?? null,
            'notes' => $details['notes'] ?? null,
            'proof_image' => $details['proof_image'] ?? null,
        ], $by);
    }

    /**
     * Record money paid in cash, by card or transfer as a receipt, with any
     * photo proving it was paid. Rent receipts note the months they pay for.
     * Money into the bank is submitted, waiting for an admin to find it in
     * the account and approve it, whoever records it.
     *
     * @param  array{paid_on: mixed, amount: mixed, purpose: string, method: string, reference?: ?string, notes?: ?string, proof_image?: ?UploadedFile}  $details
     */
    public function recordPayment(array $details, ?User $by = null, ?Cheque $cheque = null): RentalPayment
    {
        return DB::transaction(function () use ($details, $by, $cheque) {
            $paidOn = CarbonImmutable::parse($details['paid_on']);
            $coverage = $details['purpose'] === 'rent' ? $this->coverageFor((float) $details['amount']) : null;

            $payment = new RentalPayment([
                'paid_on' => $paidOn,
                'amount' => $details['amount'],
                'purpose' => $details['purpose'],
                'method' => $details['method'],
                'reference' => filled($details['reference'] ?? null) ? trim($details['reference']) : null,
                'notes' => filled($details['notes'] ?? null) ? trim($details['notes']) : null,
            ]);
            $payment->forceFill([
                'company_id' => $this->company_id,
                'room_rental_id' => $this->id,
                'receipt_number' => RentalPayment::nextNumber($this->company_id, $paidOn),
                'period_start' => $coverage[0] ?? null,
                'period_end' => $coverage[1] ?? null,
                'cheque_id' => $cheque?->id,
                'status' => 'cleared',
                'received_by' => $by?->id,
                ...$this->cashTakenBy($details['method'], $by),
            ])->save();

            if (($details['proof_image'] ?? null) instanceof UploadedFile) {
                $payment->keepProof($details['proof_image']);
            }

            return $payment;
        });
    }

    /**
     * Who holds cash `$by` takes: an admin's is handed over to the company
     * at once, a camp boss's or an area manager's stays with them until an
     * admin receives it. Money that is not cash has no holder.
     *
     * @return array<string, mixed>
     */
    private function cashTakenBy(string $method, ?User $by): array
    {
        if ($method !== 'cash') {
            return [];
        }

        $holder = $by?->cashHolder() ?? 'camp_boss';

        return $holder === 'admin'
            ? ['cash_holder' => $holder, 'handed_over_at' => now(), 'handed_over_to' => $by->id]
            : ['cash_holder' => $holder];
    }

    /**
     * Take a cheque from the tenant into the cheque register. Taken with its
     * photos, it is submitted to the bank at once, for an admin to approve
     * or bounce; it counts towards the rent only once it clears.
     *
     * @param  array{cheque_date: mixed, amount: mixed, cheque_number: string, bank_name: string, account_holder?: ?string, front_image?: ?UploadedFile, back_image?: ?UploadedFile, notes?: ?string}  $entry
     */
    public function receiveCheque(array $entry, ?User $by = null): Cheque
    {
        return DB::transaction(function () use ($entry, $by) {
            $cheque = new Cheque;
            $cheque->forceFill([
                'company_id' => $this->company_id,
                'direction' => 'received',
                'chequeable_type' => $this->getMorphClass(),
                'chequeable_id' => $this->id,
                'purpose' => 'rent',
                'sequence' => (int) $this->cheques()->where('purpose', 'rent')->max('sequence') + 1,
                'status' => 'pending',
                'notes' => filled($entry['notes'] ?? null) ? trim($entry['notes']) : null,
            ]);
            $cheque->applyEntry([
                'cheque_date' => $entry['cheque_date'],
                'amount' => $entry['amount'],
                'cheque_number' => $entry['cheque_number'],
                'bank_name' => $entry['bank_name'],
                'account_holder' => $entry['account_holder'] ?? null,
                'front_image' => $entry['front_image'] ?? null,
                'back_image' => $entry['back_image'] ?? null,
            ], $by);

            if ($cheque->status === 'received') {
                $cheque->deposit(today());
            }

            return $cheque;
        });
    }

    /**
     * Turn a cleared cheque from the tenant into a receipt on the day it cleared.
     */
    public function settleCheque(Cheque $cheque, CarbonInterface $on): RentalPayment
    {
        return $this->recordPayment([
            'paid_on' => $on,
            'amount' => $cheque->amount,
            'purpose' => 'rent',
            'method' => 'cheque',
            'reference' => "Cheque {$cheque->cheque_number}",
        ], cheque: $cheque);
    }

    /**
     * The tenant moves out on `$on`: the rental ends (rent stops the night
     * before) and any deposit handed back settles the deposit, with the
     * photos proving it was handed back.
     *
     * @param  array{amount?: ?float, method?: ?string, front_image?: ?UploadedFile, back_image?: ?UploadedFile}  $refund
     *
     * @throws ValidationException When the rental has already ended or the refund is more than the deposit held.
     */
    public function end(CarbonInterface $on, array $refund = [], ?string $note = null, ?User $by = null): void
    {
        if (! $this->isActive()) {
            throw ValidationException::withMessages(['moved_out_on' => 'This rental has already ended.']);
        }

        $held = $this->depositStanding()['held'];
        $amount = $refund['amount'] ?? null;

        if ($amount !== null && $amount > $held + 0.005) {
            throw ValidationException::withMessages(['deposit_refunded' => "Only {$held} of the deposit is held, so no more can be handed back."]);
        }

        DB::transaction(function () use ($on, $refund, $amount, $note, $by) {
            $this->forceFill([
                'status' => 'ended',
                'moved_out_on' => $on,
                'notes' => filled($note) ? trim(implode("\n", array_filter([$this->notes, trim($note)]))) : $this->notes,
            ])->save();
            $this->recountUnits();
            $this->syncInvoices();

            if ($amount > 0) {
                $this->deposit()->first()->settle([
                    'settled_on' => $on,
                    'amount' => round($amount, 2),
                    'method' => $refund['method'] ?? 'cash',
                    'paid_to' => $this->client->name,
                    'notes' => 'Handed back when moving out.',
                    'front_image' => $refund['front_image'] ?? null,
                    'back_image' => $refund['back_image'] ?? null,
                ], $by);
            }
        });
    }

    /**
     * The most of a deposit that can go to rent: while the rental runs
     * there is no cap, as rent paid ahead covers the coming months; once
     * it has ended, the rent still owed.
     */
    public function rentDepositCanPay(): ?float
    {
        return $this->collectionLimit();
    }

    /**
     * Pay `$amount` of rent from `$deposit` on `$on`, as a rent receipt
     * "by deposit". Paid while the rental runs, it covers the months to
     * come, such as the last month before moving out.
     *
     * @return array{rental_payment_id: int} What the settlement keeps, to undo it.
     *
     * @throws ValidationException When the rental has ended and owes less rent than the amount.
     */
    public function payRentFromDeposit(Deposit $deposit, float $amount, CarbonInterface $on, ?User $by = null): array
    {
        $limit = $this->rentDepositCanPay();

        if ($limit !== null && $amount > $limit + 0.005) {
            throw ValidationException::withMessages(['amount' => $limit > 0
                ? 'Only '.number_format($limit, 2).' of rent is still owed, so no more of the deposit can go to rent.'
                : 'No rent is owed on this rental, so the deposit cannot go to rent.']);
        }

        $this->unsetRelation('payments');

        $receipt = $this->recordPayment([
            'paid_on' => $on,
            'amount' => $amount,
            'purpose' => 'rent',
            'method' => Payment::FROM_DEPOSIT,
            'reference' => "Deposit {$deposit->deposit_number}",
        ], $by);

        return ['rental_payment_id' => $receipt->id];
    }

    /**
     * Take back a deposit used for rent: its receipt is voided.
     */
    public function undoRentFromDeposit(Settlement $settlement): void
    {
        $settlement->rentalPayment?->void(today(), 'The deposit was taken back from the rent.');
    }

    /**
     * Invoice every month of rent begun by today, each issued on the day it
     * begins and due GRACE_DAYS later. An invoice whose month no longer
     * reads the same, such as the last month cut short by moving out, or a
     * month past it, is voided and the month invoiced again. Then the rent
     * receipts are set against the invoices.
     */
    public function syncInvoices(): void
    {
        DB::transaction(function () {
            $periods = collect($this->rentPeriods(today()))->keyBy(fn (array $period) => $period['start']->toDateString());
            $open = $this->invoices()->whereNot('status', 'void')->get()->keyBy(fn (Invoice $invoice) => $invoice->period_start->toDateString());

            foreach ($open as $start => $invoice) {
                $period = $periods->get($start);

                if ($period === null || $invoice->period_end->toDateString() !== $period['end']->toDateString() || (float) $invoice->total !== $period['amount']) {
                    $invoice->void();
                    $open->forget($start);
                }
            }

            $units = $periods->diffKeys($open)->isEmpty() ? '' : $this->unitsAndProperty();

            foreach ($periods->diffKeys($open) as $period) {
                Invoice::raise($this, [
                    'kind' => 'rental',
                    'client_id' => $this->client_id,
                    'property_id' => $this->property_id,
                    'issue_date' => $period['start'],
                    'due_date' => $period['start']->addDays(self::GRACE_DAYS),
                    'period_start' => $period['start'],
                    'period_end' => $period['end'],
                ], [[
                    'item_type' => 'rent',
                    'description' => "Rent · {$units} · {$period['start']->format('j M Y')} – {$period['end']->format('j M Y')}",
                    'amount' => $period['rent'],
                    'vat_rate' => (float) $this->vat_rate,
                ]]);
            }

            $this->refreshInvoicePayments();
        });
    }

    /**
     * Set the rent receipts not voided against the invoices, oldest month
     * first, so each says what has been paid on it.
     */
    public function refreshInvoicePayments(): void
    {
        $remaining = round((float) $this->payments()->where('status', 'cleared')->where('purpose', 'rent')->sum('amount'), 2);

        foreach ($this->invoices()->whereNot('status', 'void')->orderBy('period_start')->orderBy('id')->get() as $invoice) {
            $share = min($remaining, (float) $invoice->total);
            $invoice->recordPaid($share);
            $remaining = round($remaining - $share, 2);
        }
    }

    /**
     * The rental's units and property as an invoice names them, such as
     * "Rooms 101, 102 at Al Quoz Camp".
     */
    private function unitsAndProperty(): string
    {
        $property = $this->property()->withTrashed()->value('name');

        return ucfirst($this->unitsLabel()).($property ? " at {$property}" : '');
    }

    /**
     * The rental's units by number, removed ones included, such as
     * "rooms 101, 102 and shop S-01".
     */
    public function unitsLabel(): string
    {
        $labels = [];

        foreach (self::UNIT_KINDS as $kind) {
            $column = Property::UNIT_NUMBER_COLUMNS[$kind];
            $numbers = $this->{$kind}()->withTrashed()->orderBy($column)->pluck($column);

            if ($numbers->isNotEmpty()) {
                $labels[] = Str::plural(Str::singular($kind), $numbers->count()).' '.$numbers->join(', ');
            }
        }

        return Arr::join($labels, ', ', ' and ');
    }

    /**
     * Every unit the rental holds: its rooms, then its apartments, then its
     * shops. Uses the loaded relations when present.
     *
     * @return Collection<int, Room|Apartment|Shop>
     */
    public function units(): Collection
    {
        return $this->rooms->toBase()->concat($this->apartments)->concat($this->shops);
    }

    /**
     * The rental's units as they are saved now, in the order they were set up.
     *
     * @return Collection<int, Room|Apartment|Shop>
     */
    private function savedUnits(): Collection
    {
        return collect(self::UNIT_KINDS)->flatMap(fn (string $kind) => $this->{$kind}()->orderBy("{$kind}.id")->get());
    }

    /**
     * Move the renter from one of the rental's units to another of the same
     * kind: the rent stays the same and is shared again across its units, and
     * both units recount whether they are let.
     */
    public function moveUnit(Room|Apartment|Shop $from, Room|Apartment|Shop $to): void
    {
        $kind = $from->getTable();

        DB::transaction(function () use ($from, $to, $kind): void {
            $this->{$kind}()->detach($from->id);
            $this->{$kind}()->attach($to->id, ['company_id' => $this->company_id]);
            $this->unsetRelation($kind);
            $this->priceUnits();
            $from->recalculateOccupancy();
            $to->recalculateOccupancy();
        });
    }

    /**
     * Recount whether the rental's units are let: it holds them from its
     * start date while it runs.
     */
    public function recountUnits(): void
    {
        $this->savedUnits()->each(fn (Room|Apartment|Shop $unit) => $unit->recalculateOccupancy());
    }

    /**
     * Each unit's part of the monthly rent, in the order given. Rooms share
     * it equally. Once an apartment or a shop is among them, each unit takes
     * its part by its own monthly rent, so a shop is not priced like the
     * flat beside it; equally when one of them has no rent set. The last
     * share takes what rounding leaves.
     *
     * @param  Collection<int, Room|Apartment|Shop>  $units  with their monthly rent
     * @return list<float>
     */
    public function unitShares(Collection $units): array
    {
        $rent = (float) $this->monthly_rent;
        $rates = $units->map(fn (Room|Apartment|Shop $unit) => (float) $unit->monthly_rent)->values();

        if ($units->every(fn (Room|Apartment|Shop $unit) => $unit instanceof Room) || $rates->contains(fn (float $rate) => $rate <= 0)) {
            return self::evenShares($rent, $units->count());
        }

        $shares = $rates->slice(0, -1)->map(fn (float $rate) => round($rent * $rate / $rates->sum(), 2))->all();

        return [...$shares, round($rent - array_sum($shares), 2)];
    }

    /**
     * Set each unit's monthly rent to its share of the rental's, so they
     * show what they are let at.
     */
    public function priceUnits(): void
    {
        $units = $this->savedUnits();

        foreach ($this->unitShares($units) as $index => $share) {
            $units[$index]->update(['monthly_rent' => $share]);
        }
    }

    /**
     * Units of a kind (one of UNIT_KINDS) that a short-term rental of the
     * company holds: one running or yet to start, until it is ended.
     *
     * @return list<int>
     */
    public static function heldUnitIds(string $kind, int $companyId): array
    {
        return DB::table("room_rental_{$kind}")
            ->whereIn('room_rental_id', self::query()->where('company_id', $companyId)->active()->select('id'))
            ->distinct()
            ->pluck(Str::singular($kind).'_id')
            ->all();
    }

    /**
     * Units of a kind that a short-term rental cannot take: those a running
     * or draft contract rents, and those another running rental holds.
     *
     * @return list<int>
     */
    private static function unavailableUnitIds(string $kind, int $companyId): array
    {
        $column = Str::singular($kind).'_id';

        return ContractLine::query()
            ->where('company_id', $companyId)
            ->whereNotNull($column)
            ->whereDate('end_date', '>=', today())
            ->whereHas('contract', fn (Builder $contracts) => $contracts->whereIn('status', ['draft', 'active']))
            ->pluck($column)
            ->concat(self::heldUnitIds($kind, $companyId))
            ->unique()
            ->values()
            ->all();
    }

    /**
     * The company's rooms, apartments and shops a short-term rental could
     * take whole: in service, not marked let and not held by a contract or
     * another rental, ordered by property and number.
     *
     * @return array{rooms: Collection<int, Room>, apartments: Collection<int, Apartment>, shops: Collection<int, Shop>}
     */
    public static function unitsToRent(Company $company): array
    {
        return collect(self::UNIT_KINDS)->mapWithKeys(fn (string $kind) => [$kind => $company->{$kind}()
            ->whereIn('status', $kind === 'rooms' ? ['active'] : Property::AVAILABLE_UNIT_STATUSES)
            ->whereHas('property')
            ->whereKeyNot(self::unavailableUnitIds($kind, $company->id))
            ->with('property:id,name,code')
            ->get()
            ->sortBy(fn (Room|Apartment|Shop $unit) => [$unit->property->name, $unit->{Property::UNIT_NUMBER_COLUMNS[$kind]}])
            ->values()
            ->toBase()])->all();
    }

    /**
     * Rentals people live under on `$on` (today by default): from the start
     * date until the tenant moved out.
     *
     * @param  Builder<RoomRental>  $query
     */
    #[Scope]
    protected function runningOn(Builder $query, ?CarbonInterface $on = null): void
    {
        $on ??= today();

        $query->whereDate('room_rentals.start_date', '<=', $on)
            ->where(fn (Builder $query) => $query->whereNull('room_rentals.moved_out_on')->orWhereDate('room_rentals.moved_out_on', '>', $on));
    }

    /**
     * @param  Builder<RoomRental>  $query
     */
    #[Scope]
    protected function active(Builder $query): void
    {
        $query->where('room_rentals.status', 'active');
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * The company or person that rents and pays.
     *
     * @return BelongsTo<Client, $this>
     */
    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    /**
     * @return BelongsTo<Property, $this>
     */
    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }

    /**
     * The whole rooms the rental holds, all in its property.
     *
     * @return BelongsToMany<Room, $this>
     */
    public function rooms(): BelongsToMany
    {
        return $this->belongsToMany(Room::class, 'room_rental_rooms');
    }

    /**
     * The whole apartments the rental holds, all in its property.
     *
     * @return BelongsToMany<Apartment, $this>
     */
    public function apartments(): BelongsToMany
    {
        return $this->belongsToMany(Apartment::class, 'room_rental_apartments');
    }

    /**
     * The whole shops the rental holds, all in its property.
     *
     * @return BelongsToMany<Shop, $this>
     */
    public function shops(): BelongsToMany
    {
        return $this->belongsToMany(Shop::class, 'room_rental_shops');
    }

    /**
     * The people living under the rental, up to its number of people.
     *
     * @return HasMany<Occupant, $this>
     */
    public function occupants(): HasMany
    {
        return $this->hasMany(Occupant::class);
    }

    /**
     * Every receipt, voided ones included.
     *
     * @return HasMany<RentalPayment, $this>
     */
    public function payments(): HasMany
    {
        return $this->hasMany(RentalPayment::class);
    }

    /**
     * The invoice of each month of rent, voided ones included. Read from
     * every camp, as the rental has already been checked.
     *
     * @return MorphMany<Invoice, $this>
     */
    public function invoices(): MorphMany
    {
        return $this->morphMany(Invoice::class, 'billable')->withoutGlobalScope('camps');
    }

    /**
     * Cheques the tenant has handed over.
     *
     * @return MorphMany<Cheque, $this>
     */
    public function cheques(): MorphMany
    {
        return $this->morphMany(Cheque::class, 'chequeable');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
