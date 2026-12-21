<?php

namespace App\Models;

use App\Models\Concerns\HasBillingStatement;
use App\Models\Concerns\HasCheques;
use App\Models\Concerns\HasDocumentNumber;
use App\Models\Concerns\HasExtraPayments;
use App\Models\Concerns\HasVat;
use App\Models\Concerns\LimitedToCamps;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Database\Factories\ContractFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * A client renting from the operator. What is rented, and at what rate,
 * lives in its ContractLines. The client pays `payments_per_year` times in
 * each contract year (one to twelve, spread as a head lease's are), in
 * equal amounts, by a cheque per payment period; clearing a cheque settles that period's
 * invoice. The commission and security deposit are extra payments,
 * kept apart from the rent, its invoices and its cheques.
 *
 * Lifecycle: active from the moment it is saved → ended (its end date
 * passed) or terminated (stopped early). A renewal waits as a draft until
 * its form is saved. Its units are taken from its start date to its end
 * date; nobody checks in. It says how many people live under it
 * (`people_count`), and occupants can be put on it up to that number.
 * Status changes go through activate(), markEnded() and
 * terminate(), which keep apartment and shop statuses and room counts in
 * step.
 */
#[Fillable([
    'ejari_number',
    'start_date',
    'end_date',
    'payments_per_year',
    'people_count',
    'payment_terms_days',
    'security_deposit',
    'signed_on',
    'notes',
])]
class Contract extends Model
{
    /** @use HasFactory<ContractFactory> */
    use HasBillingStatement, HasCheques, HasDocumentNumber, HasExtraPayments, HasFactory, HasVat, LimitedToCamps, SoftDeletes;

    public const NUMBER_PREFIX = 'CTR';

    public const NUMBER_COLUMN = 'contract_number';

    public const STATUSES = ['draft', 'active', 'ended', 'terminated'];

    /**
     * How many payments a year a contract can be paid in.
     */
    public const PAYMENTS_PER_YEAR = HeadLease::PAYMENTS_PER_YEAR;

    /**
     * A contract finishing within this many days can have its client emailed, to ask whether they continue.
     */
    public const NOTICE_DAYS = 100;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'start_date' => 'date',
            'end_date' => 'date',
            'signed_on' => 'date',
            'terminated_on' => 'date',
            'payments_per_year' => 'integer',
            'payment_terms_days' => 'integer',
            'people_count' => 'integer',
            'security_deposit' => 'decimal:2',
        ];
    }

    /**
     * Contracts people live under on `$on` (today by default): from the
     * start date to the end date, or up to the day it was terminated.
     *
     * @param  Builder<Contract>  $query
     */
    #[Scope]
    protected function runningOn(Builder $query, ?CarbonInterface $on = null): void
    {
        $on ??= today();

        $query->whereIn('contracts.status', ['active', 'ended', 'terminated'])
            ->whereDate('contracts.start_date', '<=', $on)
            ->whereDate('contracts.end_date', '>=', $on)
            ->where(fn (Builder $query) => $query->whereNull('contracts.terminated_on')->orWhereDate('contracts.terminated_on', '>', $on));
    }

    /**
     * How many of the contract's people live at `$propertyId`: all of them
     * when it rents only there, otherwise a share by how many its rooms
     * there sleep (a shop or apartment counts as one place).
     */
    public function peopleAt(int $propertyId): int
    {
        $lines = $this->lines()->with('room:id,capacity')->get(['id', 'contract_id', 'unit_type', 'property_id', 'room_id']);
        $here = $lines->where('property_id', $propertyId);

        if ($here->count() === $lines->count()) {
            return $this->people_count;
        }

        $places = fn (iterable $lines) => collect($lines)->sum(fn (ContractLine $line) => max(1, $line->capacity()));
        $total = $places($lines);

        return $total > 0 ? (int) round($this->people_count * $places($here) / $total) : 0;
    }

    /**
     * Drafts and running contracts can still change; ended and terminated ones are history.
     */
    public function isEditable(): bool
    {
        return in_array($this->status, ['draft', 'active'], true);
    }

    /**
     * Whether the contract is running, finishes within NOTICE_DAYS days and
     * has no renewal yet, so its client can be asked what they want.
     */
    public function isFinishingSoon(): bool
    {
        return $this->status === 'active'
            && $this->end_date->betweenIncluded(today(), today()->addDays(self::NOTICE_DAYS))
            && $this->renewal === null;
    }

    /**
     * The rent for the whole term, which a commission percentage is taken of.
     */
    public function commissionBase(): float
    {
        $months = $this->start_date->floatDiffInMonths($this->end_date->copy()->addDay());

        return round((float) $this->lines()->withoutGlobalScope('camps')->sum('monthly_rate') * $months, 2);
    }

    /**
     * The property holding most of the contract's units.
     */
    public function extraPaymentPropertyId(): ?int
    {
        return $this->lines()
            ->withoutGlobalScope('camps')
            ->selectRaw('property_id, count(*) as units')
            ->groupBy('property_id')
            ->orderByDesc('units')
            ->orderBy('property_id')
            ->value('property_id');
    }

    /**
     * The deposit is an extra payment, so it has no cheque in the schedule.
     */
    protected function plansDepositCheque(): bool
    {
        return false;
    }

    /**
     * The monthly rent of the lines running today, or on the nearest day of
     * the term for a contract that has not started or has finished.
     */
    public function monthlyValue(): float
    {
        $day = today();

        if ($day->lt($this->start_date)) {
            $day = $this->start_date;
        } elseif ($day->gt($this->end_date)) {
            $day = $this->end_date;
        }

        return round($this->lines
            ->filter(fn (ContractLine $line) => $line->covers($day))
            ->sum(fn (ContractLine $line) => (float) $line->monthly_rate), 2);
    }

    /**
     * The client's cheques come to the company.
     */
    public function chequeDirection(): string
    {
        return 'received';
    }

    /**
     * The last day of the payment period `$day` falls in (see
     * chequePeriods()), or the end date once past every period. Each
     * period has one cheque and one invoice.
     */
    private function paymentPeriodEnd(CarbonImmutable $day): CarbonImmutable
    {
        foreach ($this->chequePeriods() as [, $to]) {
            if ($to->gte($day)) {
                return $to;
            }
        }

        return $this->end_date->toImmutable();
    }

    /**
     * What the period's invoice should come to: each line's rent for it
     * (see paymentRents()), with its VAT.
     */
    public function plannedChequeAmount(CarbonImmutable $from, CarbonImmutable $to): float
    {
        $total = 0.0;

        foreach ($this->paymentRents($from, $to) as $key => $amount) {
            $total += $amount + round($amount * (float) $this->lines[$key]->vat_rate / 100, 2);
        }

        return round($total, 2);
    }

    /**
     * The payment periods of the contract year `$from` to `$to` is one of,
     * when the year's rent is split equally between them: a count that does
     * not divide twelve has periods of unequal months (two or three for five
     * a year), but its payments are still equal. Empty when each payment is
     * simply the rent of its own months.
     *
     * @return list<array{0: CarbonImmutable, 1: CarbonImmutable}>
     */
    private function paymentsSharingYear(CarbonImmutable $from, CarbonImmutable $to): array
    {
        if (12 % $this->payments_per_year === 0) {
            return [];
        }

        foreach (array_chunk($this->chequePeriods(), $this->payments_per_year) as $periods) {
            foreach ($periods as [$start, $end]) {
                if ($start->isSameDay($from) && $end->isSameDay($to)) {
                    return $periods;
                }
            }
        }

        return [];
    }

    /**
     * The rent of each line running in the payment for `$from` to `$to`, by
     * its key in `lines`: an equal share of its rent for the year when the
     * year's payments split it, otherwise its rent for those months. Shares
     * are rounded as a running total, so the payment is the year's rent
     * divided by its payments to the fils, and every payment is the same.
     *
     * @return array<int, float>
     */
    private function paymentRents(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $sharing = $this->paymentsSharingYear($from, $to);
        $rents = [];
        $running = 0.0;

        foreach ($this->lines as $key => $line) {
            if ($line->start_date->gt($to) || $line->end_date->lt($from)) {
                continue;
            }

            if ($sharing === []) {
                $rents[$key] = $this->lineRent($line, $from, $to);

                continue;
            }

            $payments = count(array_filter($sharing, fn (array $period) => $line->start_date->lte($period[1]) && $line->end_date->gte($period[0])));
            $before = round($running, 2);
            $running += $this->lineRent($line, $sharing[0][0], $sharing[count($sharing) - 1][1]) / $payments;
            $rents[$key] = round(round($running, 2) - $before, 2);
        }

        return $rents;
    }

    /**
     * A line's rent from `$from` to `$to`, pro-rated by month for the part it runs.
     */
    private function lineRent(ContractLine $line, CarbonImmutable $from, CarbonImmutable $to): float
    {
        $lineFrom = $line->start_date->gt($from) ? $line->start_date->toImmutable() : $from;
        $lineTo = $line->end_date->lt($to) ? $line->end_date->toImmutable() : $to;

        return $lineFrom->gt($lineTo) ? 0.0 : round((float) $line->monthly_rate * $lineFrom->floatDiffInMonths($lineTo->addDay()), 2);
    }

    /**
     * The rent of `$lines` from `$from` to `$to`, and the VAT charged on top of it.
     *
     * @param  Collection<int, ContractLine>  $lines
     * @return array{rent: float, vat: float}
     */
    private function rentBetween(Collection $lines, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $rent = 0.0;
        $vat = 0.0;

        foreach ($lines as $line) {
            $amount = $this->lineRent($line, $from, $to);
            $rent += $amount;
            $vat += round($amount * (float) $line->vat_rate / 100, 2);
        }

        return ['rent' => round($rent, 2), 'vat' => round($vat, 2)];
    }

    /**
     * Each contract year's rent, up to the day it was terminated. Lines are
     * read afresh and from every camp, as they may have just been saved.
     *
     * @return list<array{start: CarbonImmutable, end: CarbonImmutable, base: float, on_top: float}>
     */
    protected function vatYears(): array
    {
        $lines = $this->lines()->withoutGlobalScope('camps')->get();
        $end = $this->terminated_on?->lt($this->end_date) ? $this->terminated_on : $this->end_date;

        return array_map(function (array $year) use ($lines) {
            ['rent' => $rent, 'vat' => $vat] = $this->rentBetween($lines, ...$year);

            return ['start' => $year[0], 'end' => $year[1], 'base' => $rent, 'on_top' => $vat];
        }, Cheque::yearlyPeriods($this->start_date, $end, 1));
    }

    protected function vatCounts(): bool
    {
        return $this->status !== 'draft';
    }

    protected function vatPropertyId(): ?int
    {
        return $this->extraPaymentPropertyId();
    }

    /**
     * A saved contract plans from its stored lines; an unsaved one (checking
     * a form before it is saved) from the lines set on it.
     */
    protected function refreshChequeTerms(): void
    {
        if ($this->exists) {
            $this->load('lines');
        }
    }

    /**
     * Issue every invoice whose period starts on or before `$date`, so a
     * cheque for that period has an invoice to settle. Only a running
     * contract is invoiced.
     */
    public function invoiceThrough(CarbonInterface $date): void
    {
        if ($this->status !== 'active') {
            return;
        }

        for ($guard = 0; $guard < 600; $guard++) {
            $period = $this->nextBillingPeriod();

            if ($period === null || $period[0]->gt($date)) {
                return;
            }

            $this->generateNextInvoice();
        }
    }

    /**
     * Put a draft into force. Cheques can be collected afterwards.
     *
     * @throws ValidationException When the contract is not a draft or has no lines.
     */
    public function activate(?CarbonInterface $signedOn = null): void
    {
        if ($this->status !== 'draft') {
            throw ValidationException::withMessages(['status' => 'Only a draft contract can be activated.']);
        }

        if (! $this->lines()->exists()) {
            throw ValidationException::withMessages(['lines' => 'Add at least one line before activating the contract.']);
        }

        $this->forceFill(['status' => 'active', 'signed_on' => $this->signed_on ?? $signedOn ?? today()])->save();
        $this->syncUnitStatuses();
    }

    /**
     * Stop the contract early on `$on`. A draft can be terminated too, which
     * cancels it.
     *
     * @throws ValidationException When the contract has already ended.
     */
    public function terminate(CarbonInterface $on, ?string $reason = null): void
    {
        if (! $this->isEditable()) {
            throw ValidationException::withMessages(['status' => 'This contract has already ended.']);
        }

        DB::transaction(function () use ($on, $reason) {
            $this->forceFill(['status' => 'terminated', 'terminated_on' => $on, 'termination_reason' => $reason])->save();
            $this->syncUnitStatuses();

            // Cheques still expected for the time after the contract stops are no longer due.
            $this->cheques()->where('status', 'pending')->whereDate('cheque_date', '>', $on)->update(['status' => 'cancelled', 'cheque_status_id' => ChequeStatus::firstIn('cancelled')?->id]);
        });
    }

    /**
     * Close a running contract whose end date has passed.
     */
    public function markEnded(): void
    {
        if ($this->status !== 'active') {
            return;
        }

        DB::transaction(function () {
            $this->forceFill(['status' => 'ended'])->save();
            $this->syncUnitStatuses();
        });
    }

    /**
     * The rent cheques still to come, the last first: those the client has
     * not given yet or that are in hand and not yet at the bank. A deposit
     * used for the last rent stands in for these.
     *
     * @return Collection<int, Cheque>
     */
    public function chequesLeftForDeposit(): Collection
    {
        return $this->cheques()
            ->where('direction', 'received')
            ->where('purpose', 'rent')
            ->whereIn('status', ['pending', 'received'])
            ->orderByDesc('cheque_date')
            ->orderByDesc('sequence')
            ->orderByDesc('id')
            ->get();
    }

    /**
     * The most of a deposit that can go to rent: what the cheques still to
     * come add up to. Nothing for a draft.
     */
    public function rentDepositCanPay(): float
    {
        return $this->status === 'draft' ? 0.0 : round((float) $this->chequesLeftForDeposit()->sum('amount'), 2);
    }

    /**
     * Pay `$amount` of the contract's last rent from `$deposit` on `$on`.
     * Working back from the last cheque, each cheque it covers in full is
     * cancelled (or handed back, when it is in hand) and the one it covers
     * in part is lowered. A payment "by deposit" then settles the invoices
     * of those periods once they are issued, as credit until then.
     *
     * @return array{payment_id: int, cheque_changes: list<array<string, mixed>>} What the settlement keeps, to undo it.
     *
     * @throws ValidationException When the contract is a draft or its cheques still to come are less than the amount.
     */
    public function payRentFromDeposit(Deposit $deposit, float $amount, CarbonInterface $on, ?User $by = null): array
    {
        if ($this->status === 'draft') {
            throw ValidationException::withMessages(['amount' => 'Activate the contract before using its deposit for rent.']);
        }

        $cheques = $this->chequesLeftForDeposit();
        $limit = round((float) $cheques->sum('amount'), 2);

        if ($amount > $limit + 0.005) {
            throw ValidationException::withMessages(['amount' => $limit > 0
                ? 'The cheques still to come add up to '.number_format($limit, 2).', so no more of the deposit can go to rent.'
                : 'No cheques are left to pay on this contract, so the deposit cannot go to rent.']);
        }

        $left = $amount;
        $changes = [];
        $periods = [];

        foreach ($cheques as $cheque) {
            if ($left <= 0) {
                break;
            }

            $share = round(min($left, (float) $cheque->amount), 2);
            $note = 'Paid '.number_format($share, 2)." from deposit {$deposit->deposit_number}.";
            $changes[] = [
                'id' => $cheque->id,
                'status' => $cheque->status,
                'cheque_status_id' => $cheque->cheque_status_id,
                'amount' => (float) $cheque->amount,
                'notes' => $cheque->notes,
                'handed_over_on' => $cheque->handed_over_on?->toDateString(),
            ];

            if ($share >= (float) $cheque->amount - 0.005) {
                $cheque->status === 'received' ? $cheque->markReturned($on, $note) : $cheque->cancel($note);
            } else {
                $cheque->forceFill([
                    'amount' => round((float) $cheque->amount - $share, 2),
                    'notes' => trim(implode("\n", array_filter([$cheque->notes, $note.' The cheque is now for the rest.']))),
                ])->save();
            }

            $periods[] = ($cheque->period_start ?? $cheque->cheque_date)->toDateString();
            $left = round($left - $share, 2);
        }

        $this->invoiceThrough($on);

        $payment = new Payment([
            'received_on' => $on,
            'amount' => $amount,
            'method' => Payment::FROM_DEPOSIT,
            'status' => 'cleared',
            'reference' => "Deposit {$deposit->deposit_number} · {$this->contract_number}",
        ]);
        // Tagged with the contract, so what is not settled now is credit for its next invoices.
        $payment->forceFill([
            'company_id' => $this->company_id,
            'client_id' => $this->client_id,
            'contract_id' => $this->id,
            'payment_number' => Payment::nextNumber($this->company_id, $on),
        ])->save();

        $remaining = $amount;
        $amounts = [];

        $invoices = $this->invoices()->whereIn('status', ['issued', 'partially_paid'])->orderByDesc('period_start')->get()
            ->filter(fn (Invoice $invoice) => in_array($invoice->period_start->toDateString(), $periods, true));

        foreach ($invoices as $invoice) {
            $share = round(min($remaining, $invoice->balance()), 2);

            if ($share > 0) {
                $amounts[$invoice->id] = $share;
                $remaining = round($remaining - $share, 2);
            }
        }

        $payment->allocate($amounts);

        return ['payment_id' => $payment->id, 'cheque_changes' => $changes];
    }

    /**
     * Take back a deposit used for rent: its payment is removed and the
     * cheques it stood in for are put back as they were.
     *
     * @throws ValidationException When one of those cheques has gone to the bank since.
     */
    public function undoRentFromDeposit(Settlement $settlement): void
    {
        $changes = collect($settlement->cheque_changes ?? []);
        $cheques = $this->cheques()->whereKey($changes->pluck('id'))->get()->keyBy('id');

        foreach ($cheques as $cheque) {
            if (! in_array($cheque->status, ['pending', 'received', 'cancelled', 'returned'], true)) {
                throw ValidationException::withMessages(['settlement' => "Cheque {$cheque->sequence} has gone to the bank since, so the deposit can no longer be taken back from the rent."]);
            }
        }

        foreach ($changes as $change) {
            // The stage first, then its exact status, which the stage would otherwise reset.
            $cheques->get($change['id'])?->forceFill(['status' => $change['status']])->forceFill([
                'cheque_status_id' => $change['cheque_status_id'],
                'amount' => $change['amount'],
                'notes' => $change['notes'],
                'handed_over_on' => $change['handed_over_on'],
            ])->save();
        }

        $payment = $settlement->payment;

        if ($payment) {
            $invoiceIds = $payment->allocations()->pluck('invoice_id');
            $payment->allocations()->delete();
            $payment->delete();
            Invoice::query()->whereKey($invoiceIds)->get()->each->recalculatePaid();
        }
    }

    /**
     * Once a deposit has gone to the rent, the cheque schedule keeps the
     * cheques it lowered or stood in for, so it is not rebuilt.
     */
    protected function keepsChequeSchedule(): bool
    {
        return $this->deposit()->first()?->settlements()->where('type', 'rent')->exists() ?? false;
    }

    /**
     * A new draft for the following term with the same client, terms and lines.
     */
    public function startRenewal(): Contract
    {
        $termMonths = max(1, (int) round($this->start_date->floatDiffInMonths($this->end_date->copy()->addDay())));
        $start = $this->end_date->toImmutable()->addDay();
        $end = $start->addMonthsNoOverflow($termMonths)->subDay();

        return DB::transaction(function () use ($start, $end) {
            $renewal = $this->replicate(['contract_number', 'ejari_number', 'status', 'signed_on', 'terminated_on', 'termination_reason']);
            $renewal->forceFill([
                'contract_number' => self::nextNumber($this->company_id),
                'status' => 'draft',
                'start_date' => $start,
                'end_date' => $end,
                'renewed_from_id' => $this->id,
            ])->save();

            foreach ($this->lines as $line) {
                $line->replicate()->forceFill(['contract_id' => $renewal->id, 'start_date' => $start, 'end_date' => $end])->save();
            }

            $renewal->carryVatFrom($this);

            return $renewal;
        });
    }

    /**
     * The next period to invoice, from the day after the last invoiced period
     * (or the start date) to the end of the payment period that day falls
     * in. Null once the whole term is invoiced.
     *
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}|null
     */
    public function nextBillingPeriod(): ?array
    {
        $lastEnd = $this->invoices()->whereNot('status', 'void')->max('period_end');
        $start = $lastEnd ? CarbonImmutable::parse($lastEnd)->addDay() : $this->start_date->toImmutable();

        if ($start->gt($this->end_date)) {
            return null;
        }

        return [$start, $this->paymentPeriodEnd($start)];
    }

    /**
     * Invoice the next billing period. Each line is charged its rent for the
     * period (see paymentRents()), at its own rate and VAT. Returns
     * null when the whole term is already invoiced.
     *
     * @throws ValidationException When the contract is not active.
     */
    public function generateNextInvoice(?CarbonInterface $issueDate = null): ?Invoice
    {
        if ($this->status !== 'active') {
            throw ValidationException::withMessages(['invoice' => 'Only an active contract can be invoiced.']);
        }

        $period = $this->nextBillingPeriod();

        if ($period === null) {
            return null;
        }

        [$periodStart, $periodEnd] = $period;
        $issued = CarbonImmutable::parse($issueDate ?? today());

        $this->loadMissing(['lines.property', 'lines.room', 'lines.apartment', 'lines.shop']);

        return DB::transaction(function () use ($periodStart, $periodEnd, $issued) {
            $items = [];

            foreach ($this->paymentRents($periodStart, $periodEnd) as $key => $amount) {
                $line = $this->lines[$key];
                $from = $line->start_date->gt($periodStart) ? $line->start_date->toImmutable() : $periodStart;
                $to = $line->end_date->lt($periodEnd) ? $line->end_date->toImmutable() : $periodEnd;

                $items[] = [
                    'contract_line_id' => $line->id,
                    'item_type' => 'rent',
                    'description' => $line->describe().' · '.$from->format('j M Y').' – '.$to->format('j M Y'),
                    'quantity' => 1,
                    'unit_price' => $amount,
                    'vat_rate' => $line->vat_rate,
                    'amount' => $amount,
                    'vat_amount' => round($amount * (float) $line->vat_rate / 100, 2),
                ];
            }

            $subtotal = round(array_sum(array_map(fn (array $item) => (float) $item['amount'], $items)), 2);
            $vatAmount = round(array_sum(array_column($items, 'vat_amount')), 2);
            $total = round($subtotal + $vatAmount, 2);

            $invoice = new Invoice([
                'issue_date' => $issued,
                'due_date' => $issued->addDays($this->payment_terms_days),
                'period_start' => $periodStart,
                'period_end' => $periodEnd,
            ]);
            $invoice->forceFill([
                'company_id' => $this->company_id,
                'kind' => 'contract',
                'billable_type' => $this->getMorphClass(),
                'billable_id' => $this->id,
                'contract_id' => $this->id,
                'client_id' => $this->client_id,
                'invoice_number' => Invoice::nextNumber($this->company_id, $issued),
                'subtotal' => $subtotal,
                'vat_amount' => $vatAmount,
                'total' => $total,
                // A new invoice has no payments yet; one for nothing is settled already.
                'status' => $total > 0 ? 'issued' : 'paid',
            ])->save();

            $now = now();
            InvoiceItem::query()->insert(array_map(
                fn (array $item) => [...$item, 'invoice_id' => $invoice->id, 'created_at' => $now, 'updated_at' => $now],
                $items,
            ));

            $this->applyCredit($invoice);

            return $invoice->refresh();
        });
    }

    /**
     * Settle a new invoice from money the client paid ahead on this
     * contract: the credit left on payments collected towards it, oldest
     * first.
     */
    private function applyCredit(Invoice $invoice): void
    {
        $due = $invoice->balance();

        if ($due <= 0) {
            return;
        }

        $payments = $this->payments()
            ->where('status', 'cleared')
            ->withSum('allocations as allocated', 'amount')
            ->orderBy('received_on')
            ->orderBy('id')
            ->get();

        foreach ($payments as $payment) {
            $share = min($payment->unallocatedAmount(), $due);

            if ($share > 0) {
                $payment->allocate([$invoice->id => $share]);
                $due = round($due - $share, 2);
            }

            if ($due <= 0) {
                break;
            }
        }
    }

    /**
     * The client's bill: every invoice not voided, on the first day of its
     * period, then, while the contract runs, each payment period begun by `$through` that is not
     * invoiced yet, at what its invoice is planned to come to. Uses loaded
     * `invoices` when present.
     *
     * @return list<array{key: string, type: string, id: ?int, number: ?string, start: CarbonImmutable, end: CarbonImmutable, chargedOn: CarbonImmutable, amount: float, isPlanned: bool}>
     */
    public function billingCharges(CarbonInterface $through): array
    {
        $through = CarbonImmutable::parse($through)->startOfDay();
        $invoices = ($this->relationLoaded('invoices') ? $this->invoices : $this->invoices()->get())->reject(fn (Invoice $invoice) => $invoice->status === 'void');
        $charges = $invoices
            ->map(fn (Invoice $invoice) => [
                'key' => "invoice-{$invoice->id}",
                'type' => 'rent',
                'id' => $invoice->id,
                'number' => $invoice->invoice_number,
                'start' => $invoice->period_start->toImmutable(),
                'end' => $invoice->period_end->toImmutable(),
                'chargedOn' => $invoice->period_start->toImmutable(),
                'amount' => (float) $invoice->total,
                'isPlanned' => false,
            ])
            ->filter(fn (array $charge) => $charge['chargedOn']->lte($through))
            ->values();

        if ($this->status === 'active') {
            $lastEnd = $invoices->max('period_end');
            $start = $lastEnd ? $lastEnd->toImmutable()->addDay() : $this->start_date->toImmutable();

            for ($guard = 0; $guard < 600 && $start->lte($this->end_date) && $start->lte($through); $guard++) {
                $end = $this->paymentPeriodEnd($start);
                $planned = ['id' => null, 'number' => null, 'start' => $start, 'end' => $end, 'chargedOn' => $start, 'isPlanned' => true];

                $charges->push([...$planned, 'key' => "planned-{$start->toDateString()}", 'type' => 'rent', 'amount' => $this->plannedChequeAmount($start, $end)]);
                $start = $end->addDay();
            }
        }

        return $charges->sortBy([['chargedOn', 'asc'], ['start', 'asc']])->values()->all();
    }

    /**
     * Cleared payments towards the contract, each counting what it put
     * towards the contract's invoices plus, when it was collected towards
     * this contract, the credit it still holds for the next ones. Uses
     * loaded `invoices.allocations.payment` and `payments` (with an
     * `allocated` sum) when present.
     *
     * @return list<array{key: string, id: int, number: string, paidOn: CarbonImmutable, method: string, amount: float}>
     */
    public function billingPayments(): array
    {
        $allocations = $this->relationLoaded('invoices')
            ? $this->invoices->flatMap(fn (Invoice $invoice) => $invoice->allocations)
            : PaymentAllocation::query()->whereIn('invoice_id', $this->invoices()->select('id'))->with('payment')->get();
        $credits = ($this->relationLoaded('payments') ? $this->payments : $this->payments()->withSum('allocations as allocated', 'amount')->get())
            ->filter(fn (Payment $payment) => $payment->status === 'cleared');
        $entry = fn (Payment $payment, float $amount) => [
            'key' => "payment-{$payment->id}",
            'id' => $payment->id,
            'number' => $payment->payment_number,
            'paidOn' => $payment->received_on->toImmutable(),
            'method' => $payment->method,
            'amount' => $amount,
        ];

        $entries = $allocations
            ->filter(fn (PaymentAllocation $allocation) => $allocation->payment->status === 'cleared')
            ->groupBy('payment_id')
            ->map(fn ($shares) => $entry($shares->first()->payment, round($shares->sum(fn (PaymentAllocation $share) => (float) $share->amount), 2)));

        foreach ($credits as $payment) {
            $credit = $payment->unallocatedAmount();

            if ($credit > 0) {
                $entries->put($payment->id, $entry($payment, round(($entries->get($payment->id)['amount'] ?? 0) + $credit, 2)));
            }
        }

        return $entries->sortBy([['paidOn', 'asc'], ['id', 'asc']])->values()->all();
    }

    /**
     * Bills run to the contract's end date.
     */
    protected function lastBillingDay(): ?CarbonInterface
    {
        return $this->end_date;
    }

    /**
     * Issue the invoices of every payment period begun by `$through`, so
     * the money has an invoice to settle.
     */
    protected function prepareCollection(CarbonInterface $through): void
    {
        $this->invoiceThrough($through);
        $this->unsetRelation('invoices');
        $this->unsetRelation('payments');
    }

    /**
     * A payment from the client towards this contract, spread over its open
     * invoices oldest first. What is left over stays on the payment as
     * credit, which settles the contract's next invoices as they are issued.
     */
    protected function recordCollection(float $amount, CarbonInterface $through, string $method, ?User $by, array $details = []): Payment
    {
        $receivedOn = today();
        $payment = new Payment(['received_on' => $receivedOn, 'amount' => $amount, 'method' => $method, 'status' => 'cleared', 'reference' => $this->contract_number]);
        $payment->forceFill([
            'company_id' => $this->company_id,
            'client_id' => $this->client_id,
            'contract_id' => $this->id,
            'payment_number' => Payment::nextNumber($this->company_id, $receivedOn),
        ])->save();

        $remaining = $amount;
        $amounts = [];

        foreach ($this->invoices()->whereIn('status', ['issued', 'partially_paid'])->orderBy('period_start')->orderBy('id')->get() as $invoice) {
            if ($remaining <= 0) {
                break;
            }

            $share = min($remaining, $invoice->balance());
            $amounts[$invoice->id] = $share;
            $remaining = round($remaining - $share, 2);
        }

        $payment->allocate($amounts);

        return $payment;
    }

    /**
     * The contract's lines on a room, apartment or shop that have not ended
     * yet: the ones that move when the client changes unit.
     *
     * @return Collection<int, ContractLine>
     */
    public function linesStillOn(Room|Apartment|Shop $unit): Collection
    {
        return $this->lines()
            ->where(self::unitColumn($unit), $unit->id)
            ->whereDate('end_date', '>=', today())
            ->get();
    }

    /**
     * Move the client from one unit to another of the same kind: every line
     * still on `$from` now rents `$to` at the same rate. Lines that already
     * ended stay on `$from`. `$to` is priced at the line's rate, `$from`
     * and both
     * units recount whether they are let.
     */
    public function moveUnit(Room|Apartment|Shop $from, Room|Apartment|Shop $to): void
    {
        $column = self::unitColumn($from);

        DB::transaction(function () use ($from, $to, $column): void {
            foreach ($this->linesStillOn($from) as $line) {
                $line->update([$column => $to->id, 'property_id' => $to->property_id]);
                $line->priceUnit();
            }

            $this->syncUnitStatuses();
            $from->recalculateOccupancy();
        });
    }

    /**
     * The contract line column that points at a unit of this kind.
     */
    public static function unitColumn(Room|Apartment|Shop $unit): string
    {
        return match (true) {
            $unit instanceof Room => 'room_id',
            $unit instanceof Apartment => 'apartment_id',
            $unit instanceof Shop => 'shop_id',
        };
    }

    /**
     * Recount whether each unit on the contract is let: whether its rooms
     * are occupied, and the status of its apartments and shops.
     */
    public function syncUnitStatuses(): void
    {
        $this->lines()->with(['room', 'apartment', 'shop'])->get()
            ->map(fn (ContractLine $line) => $line->room ?? $line->apartment ?? $line->shop)
            ->filter()
            ->each(fn (Room|Apartment|Shop $unit) => $unit->recalculateOccupancy());
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * @return BelongsTo<Client, $this>
     */
    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    /**
     * @return HasMany<ContractDocument, $this>
     */
    public function documents(): HasMany
    {
        return $this->hasMany(ContractDocument::class);
    }

    /**
     * @return HasMany<ContractLine, $this>
     */
    public function lines(): HasMany
    {
        return $this->hasMany(ContractLine::class);
    }

    /**
     * @return HasMany<Invoice, $this>
     */
    public function invoices(): HasMany
    {
        return $this->hasMany(Invoice::class);
    }

    /**
     * Payments collected towards this contract's bill. Payments made
     * against the client's invoices in general are not among them.
     *
     * @return HasMany<Payment, $this>
     */
    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    /**
     * The people living under the contract, up to its number of people.
     *
     * @return HasMany<Occupant, $this>
     */
    public function occupants(): HasMany
    {
        return $this->hasMany(Occupant::class);
    }

    /**
     * @return BelongsTo<Contract, $this>
     */
    public function renewedFrom(): BelongsTo
    {
        return $this->belongsTo(Contract::class, 'renewed_from_id');
    }

    /**
     * @return HasOne<Contract, $this>
     */
    public function renewal(): HasOne
    {
        return $this->hasOne(Contract::class, 'renewed_from_id');
    }

    /**
     * The emails asking the client whether they continue or terminate.
     *
     * @return HasMany<ContractNotice, $this>
     */
    public function notices(): HasMany
    {
        return $this->hasMany(ContractNotice::class);
    }

    /**
     * @return HasOne<ContractNotice, $this>
     */
    public function latestNotice(): HasOne
    {
        return $this->hasOne(ContractNotice::class)->latestOfMany();
    }

    /**
     * Contracts renting anything at the camps; the whole contract shows, so its lines and money add up.
     *
     * @param  Builder<static>  $query
     * @param  list<int>  $propertyIds
     */
    public function limitToCamps(Builder $query, array $propertyIds): void
    {
        $query->whereHas('lines', fn (Builder $lines) => $lines->whereIn('property_id', $propertyIds));
    }

    /**
     * Its lines are checked as they are saved, after the contract itself.
     *
     * @param  list<int>  $propertyIds
     */
    public function isAtCamps(array $propertyIds): bool
    {
        return true;
    }
}
