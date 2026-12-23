<?php

namespace App\Http\Controllers\Concerns;

use App\Http\Controllers\ChequeController;
use App\Http\Controllers\MaintenanceBillController;
use App\Http\Controllers\MaintenanceJobController;
use App\Http\Controllers\OtherPaymentController;
use App\Http\Controllers\PropertyIncomeController;
use App\Http\Controllers\RentalPaymentController;
use App\Http\Controllers\UtilityBillController;
use App\Models\CashHandover;
use App\Models\Cheque;
use App\Models\Contract;
use App\Models\HeadLease;
use App\Models\MaintenanceContract;
use App\Models\MaintenanceJob;
use App\Models\OtherPayment;
use App\Models\Property;
use App\Models\PropertyIncome;
use App\Models\RentalPayment;
use App\Models\RoomRental;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use WeakMap;

/**
 * A property's payments over a period, one section at a time, as both the
 * property's payments page (every section) and the payments pages of the
 * side menu (one section, property by property) show them, so the two
 * always agree.
 *
 * Money in: the contract cheques; the short-term rentals' bank money
 * (cheques and transfers); what they still owe and the cash taken; and the
 * property's own income. Money out: the head lease and maintenance
 * contract cheques; the electricity and water meters; maintenance bills
 * paid through the bank; bills to pay and those paid in cash; and the
 * property's expenses. Each section gives its `lists` and its `summary`
 * figures. Whatever a section reads is read once per property and period,
 * so a page with every section asks the database no more than before. A
 * company that counts its extra payments as revenue gets them in the period
 * totals too (see CountsExtraPayments).
 */
trait ReadsPropertyPayments
{
    use CountsExtraPayments, ReadsMonthlyRent, ReadsUnitHoldings;

    /**
     * Cheques waiting to be cashed: expected, in the company's hands or at
     * the bank.
     */
    private const CHEQUES_WAITING = ['pending', 'received', 'deposited'];

    /**
     * Cheques that will not be cashed as they are: bounced, handed back or
     * cancelled.
     */
    private const CHEQUES_FAILED = ['bounced', 'returned', 'cancelled'];

    /**
     * What has been read so far for each property (the instance of this
     * request), by what and period.
     *
     * @var WeakMap<Property, array<string, mixed>>|null
     */
    private ?WeakMap $paymentReads = null;

    /**
     * The line of the period's income each kind of extra payment goes on,
     * for a company that counts them as revenue.
     */
    private const EXTRA_PAYMENT_LINES = ['commission' => 'commissions', 'deposit' => 'deposits', 'extra_income' => 'extraIncome'];

    /**
     * The contract cheques: those to follow until cashed, and those the
     * client settled by cash or transfer instead.
     *
     * @return array{lists: array<string, list<array<string, mixed>>>, summary: array<string, array{count: int, amount: float}>}
     */
    protected function contractChequesSection(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        [$contractCheques, $settledCheques] = $this->chequesHere($property, $from, $to);
        $settledInPeriod = $this->settledInPeriod($settledCheques, $from, $to);

        return [
            'lists' => [
                'contractCheques' => $this->chequeDetails($contractCheques),
                'settledCheques' => $this->chequeDetails($settledCheques),
            ],
            'summary' => [
                'expected' => $this->figure($contractCheques->concat($settledCheques)),
                'received' => $this->figure($this->cashedIn($contractCheques, $from, $to)->concat($settledInPeriod)),
                'settled' => $this->figure($settledInPeriod),
                'inOffice' => $this->figure($settledCheques->where('custody', 'office')),
                'waiting' => $this->figure($contractCheques->whereIn('status', self::CHEQUES_WAITING)),
                'inHand' => $this->figure($contractCheques->whereIn('status', ['received', 'deposited'])),
                'failed' => $this->figure($contractCheques->whereIn('status', self::CHEQUES_FAILED)),
            ],
        ];
    }

    /**
     * What the short-term rentals paid into the bank: their cheques, and
     * bank transfers, which count once an admin approves them.
     *
     * @return array{lists: array<string, list<array<string, mixed>>>, summary: array<string, mixed>}
     */
    protected function shortTermBankSection(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        [, , $rentalCheques] = $this->chequesHere($property, $from, $to);
        [, $bankReceipts] = $this->receiptsHere($property, $from, $to);
        $verifiedInPeriod = $this->verifiedInPeriod($bankReceipts, $from);
        $chequesCashed = $this->cashedIn($rentalCheques, $from, $to);

        return [
            'lists' => [
                'rentalCheques' => $this->chequeDetails($rentalCheques),
                'bankReceipts' => $this->receiptDetails($bankReceipts),
            ],
            'summary' => [
                'received' => round((float) $verifiedInPeriod->sum('amount') + (float) $chequesCashed->sum('amount'), 2),
                'transfers' => $this->figure($verifiedInPeriod),
                'notVerified' => $this->figure($this->unverified($bankReceipts)),
                'chequesCashed' => $this->figure($chequesCashed),
                'chequesWaiting' => $this->figure($rentalCheques->where('status', 'deposited')),
                'chequesFailed' => $this->figure($rentalCheques->whereIn('status', self::CHEQUES_FAILED)),
            ],
        ];
    }

    /**
     * What the short-term rentals still owe, to collect in cash, by
     * transfer or by cheque, and the cash taken, with the camp boss until an
     * admin confirms receiving it; the handovers confirmed in the period,
     * and what the camp boss kept from the latest one.
     *
     * @return array{lists: array<string, list<array<string, mixed>>>, summary: array<string, mixed>}
     */
    protected function unpaidCashSection(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $rentals = $this->rentalsHere($property, $from, $to);
        [$cashReceipts] = $this->receiptsHere($property, $from, $to);
        $cashInPeriod = $cashReceipts->filter(fn (RentalPayment $receipt) => $receipt->paid_on->gte($from));

        return [
            'lists' => [
                'rentals' => $rentals->all(),
                'cashReceipts' => $this->receiptDetails($cashReceipts),
                'handovers' => $this->handoversIn($property, $from, $to),
            ],
            'summary' => [
                'keptByCampBoss' => CashHandover::keptAt($property),
                'collected' => $this->figure($cashInPeriod),
                'handedOver' => $this->figure($cashInPeriod->filter(fn (RentalPayment $receipt) => ! $receipt->awaitsHandover())),
                'withCampBoss' => $this->figure($cashReceipts->filter(fn (RentalPayment $receipt) => $receipt->awaitsHandover() && $receipt->isCampBossCash())),
                'withAreaManager' => $this->figure($cashReceipts->filter(fn (RentalPayment $receipt) => $receipt->isWithAreaManager())),
                'toCollect' => round((float) $rentals->sum('statement.toPay'), 2),
                'owing' => $rentals->where('statement.toPay', '>', 0)->count(),
            ],
        ];
    }

    /**
     * The property's own income that counts as revenue, such as parking.
     *
     * @return array{lists: array<string, list<array<string, mixed>>>, summary: array<string, array{count: int, amount: float}>}
     */
    protected function incomesSection(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $incomes = $this->incomesHere($property, $from, $to);
        $inPeriod = $this->incomesInPeriod($incomes, $from);

        return [
            'lists' => [
                'incomes' => $this->incomeDetails($incomes),
            ],
            'summary' => [
                'received' => $this->figure($inPeriod),
                'cash' => $this->figure($inPeriod->where('method', 'cash')),
                'bank' => $this->figure($inPeriod->where('method', '!=', 'cash')),
                'withCampBoss' => $this->figure($this->cashIncomes($incomes)->filter(fn (PropertyIncome $income) => $income->awaitsHandover())),
            ],
        ];
    }

    /**
     * The cheques the company pays under the head leases (for super admins
     * only, `$seesLandlords`) and the maintenance contracts.
     *
     * @return array{lists: array<string, list<array<string, mixed>>>, summary: array<string, float>}
     */
    protected function agreementsSection(Property $property, CarbonImmutable $from, CarbonImmutable $to, bool $seesLandlords): array
    {
        $shown = $this->agreementsHere($property, $from, $to)->filter(fn (array $agreement) => $seesLandlords || $agreement['kind'] !== 'head_lease');

        return [
            'lists' => [
                'agreements' => $shown->values()->all(),
            ],
            'summary' => [
                'due' => round((float) $shown->sum('due'), 2),
                'paid' => round((float) $shown->sum('paidInPeriod'), 2),
                'left' => round((float) $shown->sum('left'), 2),
            ],
        ];
    }

    /**
     * Each electricity and water meter's bill for each month of the period
     * up to this one, and the bills paid.
     *
     * @return array{lists: array<string, mixed>, summary: array<string, mixed>}
     */
    protected function utilitiesSection(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $meters = $this->metersHere($property, $from, $to);
        $paid = $this->utilityBillsPaid($property, $from, $to);

        return [
            'lists' => [
                'meters' => $meters,
                'utilityBills' => $this->otherDetails($paid),
            ],
            'summary' => [
                'paid' => $this->figure($paid->filter(fn (OtherPayment $payment) => $payment->payment_date->gte($from))),
                'toPay' => collect($meters)->whereNull('bill')->count(),
                'withCampBoss' => $this->figure($paid->filter(fn (OtherPayment $payment) => $payment->awaitsHandover())),
            ],
        ];
    }

    /**
     * The maintenance bills paid by cheque or bank transfer.
     *
     * @return array{lists: array<string, list<array<string, mixed>>>, summary: array<string, array{count: int, amount: float}>}
     */
    protected function outBankSection(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        [, $bankBills] = $this->paidBillsByMethod($property, $from, $to);

        return [
            'lists' => [
                'bankBills' => $this->billDetails($bankBills),
            ],
            'summary' => [
                'bills' => $this->figure($bankBills),
                'byCheque' => $this->figure($bankBills->where('payment_method', 'cheque')),
            ],
        ];
    }

    /**
     * The maintenance bills still to pay, and those the camp boss paid in
     * cash, to settle off the handover.
     *
     * @return array{lists: array<string, list<array<string, mixed>>>, summary: array<string, mixed>}
     */
    protected function outCashSection(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        [, $billsToPay] = $this->billsHere($property, $from, $to);
        [$cashBills] = $this->paidBillsByMethod($property, $from, $to);
        $unpaidBills = $this->unpaidBills($property, $from, $to);

        return [
            'lists' => [
                'billsToPay' => $this->billDetails($billsToPay),
                'cashBills' => $this->billDetails($cashBills),
            ],
            'summary' => [
                'toPay' => $this->figure($unpaidBills),
                'toCost' => $billsToPay->count() - $unpaidBills->count(),
                'spent' => $this->figure($cashBills->filter(fn (MaintenanceJob $job) => $job->paid_on->gte($from))),
                'toSettle' => $this->figure($cashBills->filter(fn (MaintenanceJob $job) => $job->awaitsHandover())),
            ],
        ];
    }

    /**
     * The property's expenses besides the meters, such as a permit fee.
     *
     * @return array{lists: array<string, list<array<string, mixed>>>, summary: array<string, array{count: int, amount: float}>}
     */
    protected function expensesSection(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        [, $expenses] = $this->expensesHere($property, $from, $to);
        [$paid, $toPay] = $expenses->partition(fn (OtherPayment $payment) => $payment->isPaid());
        $paidInPeriod = $paid->filter(fn (OtherPayment $payment) => $payment->payment_date->gte($from));

        return [
            'lists' => [
                'expenses' => $this->otherDetails($expenses),
            ],
            'summary' => [
                'paid' => $this->figure($paidInPeriod),
                'cash' => $this->figure($paidInPeriod->where('method', 'cash')),
                'bank' => $this->figure($paidInPeriod->where('method', '!=', 'cash')),
                'toPay' => $this->figure($toPay->where('status', 'pending')),
                'withCampBoss' => $this->figure($this->cashOthers($property, $from, $to)->filter(fn (OtherPayment $payment) => $payment->awaitsHandover())),
            ],
        ];
    }

    /**
     * The period in short: the camp boss's cash, what came in, went out and
     * was left over, and what is still to pay. Without `$withLandlord` (for
     * a camp boss) the landlord's rent is left out of what went out and is
     * still to pay, and so is the profit, which would not add up without it.
     *
     * @return array<string, mixed>
     */
    protected function periodTotals(Property $property, CarbonImmutable $from, CarbonImmutable $to, bool $withLandlord = true): array
    {
        [$contractCheques, $settledCheques, $rentalCheques] = $this->chequesHere($property, $from, $to);
        [$cashReceipts, $bankReceipts] = $this->receiptsHere($property, $from, $to);
        [$billsPaid] = $this->billsHere($property, $from, $to);
        [, $expenses] = $this->expensesHere($property, $from, $to);
        $agreements = $this->agreementsHere($property, $from, $to);
        $incomes = $this->incomesHere($property, $from, $to);
        $othersPaid = $expenses->filter(fn (OtherPayment $payment) => $payment->isPaid());
        $paidSince = fn (Collection $items, string $date) => $items->filter(fn (Model $item) => $item->{$date}->gte($from));
        $income = [
            'contractCheques' => round((float) $this->cashedIn($contractCheques, $from, $to)->sum('amount'), 2),
            'chequesSettled' => round((float) $this->settledInPeriod($settledCheques, $from, $to)->sum('amount'), 2),
            'rentalCheques' => round((float) $this->cashedIn($rentalCheques, $from, $to)->sum('amount'), 2),
            'transfers' => round((float) $this->verifiedInPeriod($bankReceipts, $from)->sum('amount'), 2),
            'cash' => round((float) $paidSince($cashReceipts, 'paid_on')->sum('amount'), 2),
            'propertyIncome' => round((float) $this->incomesInPeriod($incomes, $from)->sum('amount'), 2),
            ...$this->extraPaymentsHere($property, $from, $to, 'in'),
        ];
        $spent = [
            'landlord' => round((float) $agreements->where('kind', 'head_lease')->sum('paidInPeriod'), 2),
            'contracts' => round((float) $agreements->where('kind', 'maintenance_contract')->sum('paidInPeriod'), 2),
            'bills' => round((float) $paidSince($billsPaid, 'paid_on')->sum('amount'), 2),
            'utilities' => round((float) $paidSince($this->utilityBillsPaid($property, $from, $to), 'payment_date')->sum('amount'), 2),
            'others' => round((float) $paidSince($othersPaid, 'payment_date')->sum('amount'), 2),
            ...$this->extraPaymentsHere($property, $from, $to, 'out'),
        ];

        $profit = round(array_sum($income) - array_sum($spent), 2);

        if (! $withLandlord) {
            unset($spent['landlord']);
            $agreements = $agreements->where('kind', '!=', 'head_lease');
            $profit = null;
        }

        return [
            'campBoss' => $this->campBossCash($property, $this->campBossReceipts($cashReceipts)->toBase()->concat($this->cashIncomes($incomes)), $this->cashSpent($property, $from, $to), $from),
            'income' => [...$income, 'total' => round(array_sum($income), 2), 'notVerified' => round((float) $this->unverified($bankReceipts)->sum('amount'), 2)],
            'expenses' => [...$spent, 'total' => round(array_sum($spent), 2)],
            'profit' => $profit,
            'toPay' => round($agreements->sum('due') + (float) $this->unpaidBills($property, $from, $to)->sum('amount') + (float) $expenses->where('status', 'pending')->sum('amount'), 2),
            'paidOut' => round(array_sum($spent), 2),
        ];
    }

    /**
     * What the period is expected to bring in and take out, whenever it is
     * paid: the estimate to hold the period's actual money against. In: the
     * contracts' rent cheques dated in it (this property's part, as the
     * property list's estimated rent), the short-term rent charged in it and
     * the property's own income. Out: the head lease and maintenance
     * contract cheques dated in it, each meter's bill for each of its months
     * (a bill not entered yet guessed from the meter's last one), the
     * maintenance bills of work done in it and the expenses dated in it.
     * Each line has how much of it is already done (received or paid).
     * Without `$withLandlord` (for a camp boss) the landlord's rent and the
     * net are left out.
     *
     * @return array{in: array<string, mixed>, out: array<string, mixed>, net: ?float}
     */
    protected function periodEstimates(Property $property, CarbonImmutable $from, CarbonImmutable $to, bool $withLandlord = true): array
    {
        $line = fn (float $amount, float $done, array $more = []): array => [...$more, 'amount' => round($amount, 2), 'done' => round(min($done, $amount), 2)];
        $rent = $this->rentDueBetween($property->company, [$property->id], $from, $to);
        $incomes = $this->incomesInPeriod($this->incomesHere($property, $from, $to), $from);
        $agreementCheques = $this->agreementChequesDue($property, $from, $to);
        $isDone = fn (Cheque $cheque): bool => $cheque->status === 'cleared' || $cheque->settled_by !== null;
        $chequesOf = fn (string $type) => $agreementCheques->filter(fn (Cheque $cheque) => $cheque->chequeable_type === (new $type)->getMorphClass());
        $chequeLine = fn (Collection $cheques) => $line((float) $cheques->sum('amount'), (float) $cheques->filter($isDone)->sum('amount'), ['count' => $cheques->count()]);
        $bills = MaintenanceJob::query()
            ->where('property_id', $property->id)
            ->where('amount', '>', 0)
            ->whereBetween(DB::raw('coalesce(completed_on, reported_on)'), [$from->toDateString(), $to->toDateString()])
            ->get(['id', 'amount', 'paid_on']);
        $expenses = OtherPayment::query()
            ->where('property_id', $property->id)
            ->whereNull('utility_meter_id')
            ->where('status', '!=', 'cancelled')
            ->whereDate('payment_date', '>=', $from)
            ->whereDate('payment_date', '<=', $to)
            ->get(['id', 'amount', 'status']);

        $in = [
            'contractRent' => $line((float) $rent->where('kind', 'contract')->sum('amount'), (float) $rent->where('kind', 'contract')->sum('received')),
            'shortTermRent' => $line((float) $rent->where('kind', 'rental')->sum('amount'), (float) $rent->where('kind', 'rental')->sum('received')),
            'propertyIncome' => $line((float) $incomes->sum('amount'), (float) $incomes->sum('amount')),
        ];
        $out = [
            ...($withLandlord ? ['landlord' => $chequeLine($chequesOf(HeadLease::class))] : []),
            'contracts' => $chequeLine($chequesOf(MaintenanceContract::class)),
            'utilities' => $this->utilitiesExpected($property, $from, $to),
            'bills' => $line((float) $bills->sum('amount'), (float) $bills->filter(fn (MaintenanceJob $job) => $job->isPaid())->sum('amount')),
            'others' => $line((float) $expenses->sum('amount'), (float) $expenses->filter(fn (OtherPayment $payment) => $payment->isPaid())->sum('amount')),
        ];
        $side = fn (array $lines): array => [
            'lines' => $lines,
            'total' => round(array_sum(array_column($lines, 'amount')), 2),
            'done' => round(array_sum(array_column($lines, 'done')), 2),
            'left' => round(array_sum(array_column($lines, 'amount')) - array_sum(array_column($lines, 'done')), 2),
        ];
        $in = $side($in);
        $out = $side($out);

        return ['in' => $in, 'out' => $out, 'net' => $withLandlord ? round($in['total'] - $out['total'], 2) : null];
    }

    /**
     * The cheques the company pays under the property's head leases (not
     * drafts) and maintenance contracts that are dated in the period, for
     * rent rather than a deposit. Those cancelled or handed back are no
     * longer due, unless settled another way, and a bounced one replaced
     * counts through its replacement.
     *
     * @return Collection<int, Cheque>
     */
    private function agreementChequesDue(Property $property, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return Cheque::query()
            ->where('company_id', $property->company_id)
            ->where('direction', 'issued')
            ->where('purpose', 'rent')
            ->whereDate('cheque_date', '>=', $from)
            ->whereDate('cheque_date', '<=', $to)
            ->whereHasMorph('chequeable', [HeadLease::class, MaintenanceContract::class], fn (Builder $agreement, string $type) => $type === HeadLease::class
                ? $agreement->where('property_id', $property->id)->where('status', '!=', 'draft')
                : $agreement->where('property_id', $property->id))
            ->where(fn (Builder $query) => $query->whereNotIn('status', ['cancelled', 'returned'])->orWhereNotNull('settled_by'))
            ->whereDoesntHave('replacement')
            ->get(['id', 'chequeable_type', 'chequeable_id', 'amount', 'status', 'settled_by']);
    }

    /**
     * Each electricity and water meter's bill for every month of the
     * period: the bill entered, or else the meter's last bill as a guess
     * (`guessed` counts those), nothing for a meter never billed.
     *
     * @return array{amount: float, done: float, guessed: int}
     */
    private function utilitiesExpected(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $meters = $property->utilityMeters()->get(['id']);
        $months = collect();

        for ($month = $from->startOfMonth(); $month->lte($to); $month = $month->addMonth()) {
            $months->push($month->format('Y-m'));
        }

        if ($meters->isEmpty()) {
            return ['amount' => 0.0, 'done' => 0.0, 'guessed' => 0];
        }

        $bills = OtherPayment::query()
            ->whereIn('utility_meter_id', $meters->pluck('id'))
            ->where('status', '!=', 'cancelled')
            ->whereDate('billing_month', '<=', $to)
            ->orderBy('billing_month')
            ->get(['id', 'utility_meter_id', 'billing_month', 'amount', 'status'])
            ->groupBy('utility_meter_id');
        $amount = 0.0;
        $done = 0.0;
        $guessed = 0;

        foreach ($meters as $meter) {
            /** @var Collection<int, OtherPayment> $meterBills */
            $meterBills = $bills->get($meter->id, collect());

            foreach ($months as $month) {
                $bill = $meterBills->first(fn (OtherPayment $bill) => $bill->billing_month->format('Y-m') === $month);
                $last = $meterBills->last(fn (OtherPayment $bill) => $bill->billing_month->format('Y-m') < $month);

                if ($bill !== null) {
                    $amount += (float) $bill->amount;
                    $done += $bill->isPaid() ? (float) $bill->amount : 0.0;
                } elseif ($last !== null) {
                    $amount += (float) $last->amount;
                    $guessed++;
                }
            }
        }

        return ['amount' => round($amount, 2), 'done' => round($done, 2), 'guessed' => $guessed];
    }

    /**
     * For a company that counts its extra payments as revenue, what they
     * took in here in the period, each kind on its own (`$direction` in:
     * commissions, deposits and extra income), or what was paid out of
     * them (out). Nothing for any other company.
     *
     * @return array<string, float>
     */
    private function extraPaymentsHere(Property $property, CarbonImmutable $from, CarbonImmutable $to, string $direction): array
    {
        if (! $property->company->countsExtraPaymentsAsRevenue()) {
            return [];
        }

        return $this->readOnce("extra-{$direction}", $property, $from, $to, function () use ($property, $from, $to, $direction): array {
            $byKind = DB::query()
                ->fromSub($direction === 'in' ? $this->extraPaymentsReceived($property->company) : $this->extraPaymentsPaidOut($property->company), 'extra')
                ->where('property_id', $property->id)
                ->whereDate('date', '>=', $from->toDateString())
                ->whereDate('date', '<=', $to->toDateString())
                ->groupBy('kind')
                ->selectRaw('kind, sum(amount) as total')
                ->pluck('total', 'kind');

            if ($direction === 'out') {
                return ['extraPaidOut' => round((float) $byKind->sum(), 2)];
            }

            return collect(self::EXTRA_PAYMENT_LINES)->mapWithKeys(fn (string $line, string $kind) => [$line => round((float) ($byKind[$kind] ?? 0), 2)])->all();
        });
    }

    /**
     * Everything the camp boss handles in cash here that an admin settles
     * in one handover: rent and property income taken, and bills and
     * expenses paid out of it.
     *
     * With them, what the camp boss kept from the last handover, due in
     * this one.
     *
     * @return array{receipts: list<array<string, mixed>>, incomes: list<array<string, mixed>>, bills: list<array<string, mixed>>, others: list<array<string, mixed>>, kept: float}
     */
    protected function handoverItems(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        [$cashReceipts] = $this->receiptsHere($property, $from, $to);
        [$cashBills] = $this->paidBillsByMethod($property, $from, $to);

        return [
            'kept' => CashHandover::keptAt($property),
            'receipts' => $this->receiptDetails($this->campBossReceipts($cashReceipts)),
            'incomes' => $this->incomeDetails($this->incomesHere($property, $from, $to)),
            'bills' => $this->billDetails($cashBills),
            'others' => $this->otherDetails($this->cashOthers($property, $from, $to)),
        ];
    }

    /**
     * Read `$what` for a property and period only once.
     *
     * @template TValue
     *
     * @param  Closure(): TValue  $read
     * @return TValue
     */
    private function readOnce(string $what, Property $property, CarbonImmutable $from, CarbonImmutable $to, Closure $read): mixed
    {
        $this->paymentReads ??= new WeakMap;
        $key = "{$what}:{$from->toDateString()}:{$to->toDateString()}";
        $reads = $this->paymentReads[$property] ?? [];

        if (! array_key_exists($key, $reads)) {
            $reads[$key] = $read();
            $this->paymentReads[$property] = $reads;
        }

        return $reads[$key];
    }

    /**
     * The client cheques here: the contract cheques still to cash, those
     * settled otherwise, and the short-term rentals' cheques.
     *
     * @return array{0: Collection<int, Cheque>, 1: Collection<int, Cheque>, 2: Collection<int, Cheque>}
     */
    private function chequesHere(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        return $this->readOnce('cheques', $property, $from, $to, function () use ($property, $from, $to): array {
            [$contractCheques, $rentalCheques] = $this->clientCheques($property, $from, $to)->partition(fn (Cheque $cheque) => $cheque->chequeable instanceof Contract);
            [$settledCheques, $contractCheques] = $contractCheques->partition(fn (Cheque $cheque) => $cheque->isSettledOtherwise());

            return [$contractCheques->values(), $settledCheques->values(), $rentalCheques->values()];
        });
    }

    /**
     * The short-term receipts here: cash, then bank.
     *
     * @return array{0: Collection<int, RentalPayment>, 1: Collection<int, RentalPayment>}
     */
    private function receiptsHere(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        return $this->readOnce('receipts', $property, $from, $to, function () use ($property, $from, $to): array {
            [$cash, $bank] = $this->rentalReceipts($property, $from, $to)->partition(fn (RentalPayment $receipt) => $receipt->method === 'cash');

            return [$cash->values(), $bank->values()];
        });
    }

    /**
     * The short-term rentals' bills here.
     *
     * @return Collection<int, array<string, mixed>>
     */
    private function rentalsHere(Property $property, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return $this->readOnce('rentals', $property, $from, $to, fn (): Collection => collect($this->billingAccounts($property, $this->unitHoldings($property, $from, $to), $from, $to))
            ->where('kind', 'rental')
            ->values());
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    private function agreementsHere(Property $property, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return $this->readOnce('agreements', $property, $from, $to, fn (): Collection => collect($this->agreementsToPay($property, $from, $to)));
    }

    /**
     * The maintenance bills here: paid, then still to pay (or to cost).
     *
     * @return array{0: Collection<int, MaintenanceJob>, 1: Collection<int, MaintenanceJob>}
     */
    private function billsHere(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        return $this->readOnce('bills', $property, $from, $to, function () use ($property, $from, $to): array {
            [$paid, $toPay] = $this->maintenanceBills($property, $from, $to)->partition(fn (MaintenanceJob $job) => $job->isPaid());

            return [$paid->values(), $toPay->values()];
        });
    }

    /**
     * The bills paid: in cash, then through the bank.
     *
     * @return array{0: Collection<int, MaintenanceJob>, 1: Collection<int, MaintenanceJob>}
     */
    private function paidBillsByMethod(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        [$paid] = $this->billsHere($property, $from, $to);
        [$cash, $bank] = $paid->partition(fn (MaintenanceJob $job) => $job->payment_method === 'cash');

        return [$cash->values(), $bank->values()];
    }

    /**
     * The bills with a cost still to pay, leaving out finished work not costed yet.
     *
     * @return Collection<int, MaintenanceJob>
     */
    private function unpaidBills(Property $property, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        [, $toPay] = $this->billsHere($property, $from, $to);

        return $toPay->filter(fn (MaintenanceJob $job) => $job->isBill())->values();
    }

    /**
     * The expenses here: the meters' bills, then the rest.
     *
     * @return array{0: Collection<int, OtherPayment>, 1: Collection<int, OtherPayment>}
     */
    private function expensesHere(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        return $this->readOnce('expenses', $property, $from, $to, function () use ($property, $from, $to): array {
            [$utilities, $others] = $this->otherPayments($property, $from, $to)->partition(fn (OtherPayment $payment) => $payment->utility_meter_id !== null);

            return [$utilities->values(), $others->values()];
        });
    }

    /**
     * @return Collection<int, OtherPayment>
     */
    private function utilityBillsPaid(Property $property, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        [$utilities] = $this->expensesHere($property, $from, $to);

        return $utilities->filter(fn (OtherPayment $payment) => $payment->isPaid())->values();
    }

    /**
     * The expenses and meter bills paid in cash.
     *
     * @return Collection<int, OtherPayment>
     */
    private function cashOthers(Property $property, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        [, $expenses] = $this->expensesHere($property, $from, $to);

        return $expenses->filter(fn (OtherPayment $payment) => $payment->isPaid())
            ->concat($this->utilityBillsPaid($property, $from, $to))
            ->where('method', 'cash')
            ->values();
    }

    /**
     * Everything the camp boss paid in cash: bills and expenses.
     *
     * @return Collection<int, MaintenanceJob|OtherPayment>
     */
    private function cashSpent(Property $property, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        [$cashBills] = $this->paidBillsByMethod($property, $from, $to);

        return $cashBills->concat($this->cashOthers($property, $from, $to));
    }

    /**
     * @return Collection<int, PropertyIncome>
     */
    private function incomesHere(Property $property, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return $this->readOnce('incomes', $property, $from, $to, fn (): Collection => $this->propertyIncomes($property, $from, $to));
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function metersHere(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        return $this->readOnce('meters', $property, $from, $to, fn (): array => $this->meterMonths($property, $from, $to));
    }

    /**
     * @param  Collection<int, PropertyIncome>  $incomes
     * @return Collection<int, PropertyIncome>
     */
    private function incomesInPeriod(Collection $incomes, CarbonImmutable $from): Collection
    {
        return $incomes->filter(fn (PropertyIncome $income) => $income->isReceived() && $income->received_on->gte($from));
    }

    /**
     * The property income received in cash, from the period or before.
     *
     * @param  Collection<int, PropertyIncome>  $incomes
     * @return Collection<int, PropertyIncome>
     */
    private function cashIncomes(Collection $incomes): Collection
    {
        return $incomes->filter(fn (PropertyIncome $income) => $income->isReceived())->where('method', 'cash');
    }

    /**
     * @param  Collection<int, Cheque>  $settledCheques
     * @return Collection<int, Cheque>
     */
    private function settledInPeriod(Collection $settledCheques, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return $settledCheques->filter(fn (Cheque $cheque) => $cheque->settled_on->betweenIncluded($from, $to));
    }

    /**
     * The bank transfers approved, paid in the period.
     *
     * @param  Collection<int, RentalPayment>  $bankReceipts
     * @return Collection<int, RentalPayment>
     */
    private function verifiedInPeriod(Collection $bankReceipts, CarbonImmutable $from): Collection
    {
        return $bankReceipts->filter(fn (RentalPayment $receipt) => ! $receipt->awaitsVerification() && $receipt->paid_on->gte($from));
    }

    /**
     * @param  Collection<int, RentalPayment>  $bankReceipts
     * @return Collection<int, RentalPayment>
     */
    private function unverified(Collection $bankReceipts): Collection
    {
        return $bankReceipts->filter(fn (RentalPayment $receipt) => $receipt->awaitsVerification());
    }

    /**
     * Each electricity and water meter's bill for each month of the period
     * up to this one: the bill once paid, otherwise empty, for the amount
     * to be entered and paid. Months run oldest first, and within a month
     * electricity comes before water. A bill undone (cancelled) leaves its
     * month empty again.
     *
     * @return list<array<string, mixed>>
     */
    private function meterMonths(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $thisMonth = CarbonImmutable::parse($property->company->localNow()->format('Y-m-01'));
        $last = $to->startOfMonth()->min($thisMonth);
        $months = collect();

        for ($month = $from->startOfMonth(); $month->lte($last); $month = $month->addMonth()) {
            $months->push($month);
        }

        return UtilityBillController::rows($property->utilityMeters()->inListOrder()->get(), $months);
    }

    /**
     * The cheques cashed in the period. One dated in it but cashed in
     * another is listed, but its money counts in the period it was cashed.
     *
     * @param  Collection<int, Cheque>  $cheques
     * @return Collection<int, Cheque>
     */
    private function cashedIn(Collection $cheques, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return $cheques->filter(fn (Cheque $cheque) => $cheque->status === 'cleared' && $cheque->cleared_on?->betweenIncluded($from, $to));
    }

    /**
     * The cash receipts the camp boss took, theirs to hand over: not those
     * an area manager holds or an admin took.
     *
     * @param  Collection<int, RentalPayment>  $cashReceipts
     * @return Collection<int, RentalPayment>
     */
    private function campBossReceipts(Collection $cashReceipts): Collection
    {
        return $cashReceipts->filter(fn (RentalPayment $receipt) => $receipt->isCampBossCash())->values();
    }

    /**
     * How many items there are and what they come to.
     *
     * @param  Collection<int, Model>  $items
     * @return array{count: int, amount: float}
     */
    private function figure(Collection $items): array
    {
        return ['count' => $items->count(), 'amount' => round((float) $items->sum('amount'), 2)];
    }

    /**
     * The camp boss's cash over the period: what was collected (rent and
     * property income) and what was paid out of it, what was already settled with an admin, and what is
     * brought forward from before, still to settle. What is left to hand
     * over is everything not settled yet, less what was spent, with what the
     * camp boss kept from the last handover (`kept`, on `keptOn`); below
     * nothing, the company owes the camp boss.
     *
     * @param  Collection<int, RentalPayment|PropertyIncome>  $receipts
     * @param  Collection<int, MaintenanceJob|OtherPayment>  $spent
     * @return array{received: float, spent: float, settled: float, broughtForward: float, kept: float, keptOn: string|null, toHandOver: float}
     */
    private function campBossCash(Property $property, Collection $receipts, Collection $spent, CarbonImmutable $from): array
    {
        $lastHandover = CashHandover::latestAt($property);
        $kept = (float) ($lastHandover?->kept ?? 0);
        $isEarlier = fn (RentalPayment|PropertyIncome|MaintenanceJob|OtherPayment $item) => self::paidOn($item)->lt($from);
        $total = fn (Collection $items) => (float) $items->sum('amount');
        [$receiptsBefore, $receiptsInPeriod] = $receipts->partition($isEarlier);
        [$spentBefore, $spentInPeriod] = $spent->partition($isEarlier);
        $waiting = fn (RentalPayment|PropertyIncome|MaintenanceJob|OtherPayment $item) => $item->awaitsHandover();

        return [
            'received' => round($total($receiptsInPeriod), 2),
            'spent' => round($total($spentInPeriod), 2),
            'settled' => round($total($receiptsInPeriod->reject($waiting)) - $total($spentInPeriod->reject($waiting)), 2),
            'broughtForward' => round($total($receiptsBefore) - $total($spentBefore), 2),
            'kept' => $kept,
            'keptOn' => $kept !== 0.0 ? $lastHandover->created_at?->toDateString() : null,
            'toHandOver' => round($total($receipts->filter($waiting)) - $total($spent->filter($waiting)) + $kept, 2),
        ];
    }

    /**
     * The camp boss's cash handovers at `$property` confirmed in the
     * period, latest first.
     *
     * @return list<array<string, mixed>>
     */
    private function handoversIn(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        return CashHandover::query()
            ->where('company_id', $property->company_id)
            ->where('property_id', $property->id)
            ->whereDate('created_at', '>=', $from->toDateString())
            ->whereDate('created_at', '<=', $to->toDateString())
            ->with('receivedBy:id,name')
            ->latest('id')
            ->get()
            ->map(fn (CashHandover $handover) => $handover->details())
            ->all();
    }

    /**
     * The day money changed hands: a receipt or bill was paid, an expense
     * made or an income received.
     */
    private static function paidOn(RentalPayment|PropertyIncome|MaintenanceJob|OtherPayment $item): CarbonInterface
    {
        return match (true) {
            $item instanceof OtherPayment => $item->payment_date,
            $item instanceof PropertyIncome => $item->received_on,
            default => $item->paid_on,
        };
    }

    /**
     * @param  Collection<int, Cheque>  $cheques
     * @return list<array<string, mixed>>
     */
    private function chequeDetails(Collection $cheques): array
    {
        return $cheques->map(fn (Cheque $cheque) => ChequeController::details($cheque))->values()->all();
    }

    /**
     * @param  Collection<int, RentalPayment>  $receipts
     * @return list<array<string, mixed>>
     */
    private function receiptDetails(Collection $receipts): array
    {
        return $receipts->map(fn (RentalPayment $receipt) => RentalPaymentController::details($receipt))->values()->all();
    }

    /**
     * @param  Collection<int, PropertyIncome>  $incomes
     * @return list<array<string, mixed>>
     */
    private function incomeDetails(Collection $incomes): array
    {
        return $incomes->map(fn (PropertyIncome $income) => PropertyIncomeController::details($income))->values()->all();
    }

    /**
     * @param  Collection<int, MaintenanceJob>  $bills
     * @return list<array<string, mixed>>
     */
    private function billDetails(Collection $bills): array
    {
        return $bills->map(fn (MaintenanceJob $job) => MaintenanceBillController::details($job))->values()->all();
    }

    /**
     * @param  Collection<int, OtherPayment>  $payments
     * @return list<array<string, mixed>>
     */
    private function otherDetails(Collection $payments): array
    {
        return $payments->map(fn (OtherPayment $payment) => OtherPaymentController::details($payment))->values()->all();
    }

    /**
     * What the short-term rentals here paid by cash, bank transfer or card
     * in the period, latest first, with the cash from before it still with
     * the camp boss and the bank payments from before it an admin has not
     * yet found in the account. Voided receipts are left out, and so are
     * those of cheques, which are listed as cheques.
     *
     * @return Collection<int, RentalPayment>
     */
    private function rentalReceipts(Property $property, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return RentalPayment::query()
            ->where('company_id', $property->company_id)
            ->whereHas('rental', fn (Builder $rental) => $rental->where('property_id', $property->id))
            ->with([
                'rental:id,rental_number,client_id,property_id',
                'rental.client:id,name',
                'receivedBy:id,name',
                'handedOverTo:id,name',
                'verifiedBy:id,name',
            ])
            ->where('status', 'cleared')
            ->whereIn('method', ['cash', ...RentalPayment::BANK_METHODS])
            ->where(fn (Builder $query) => $query
                ->where(fn (Builder $inPeriod) => $inPeriod->whereDate('paid_on', '>=', $from)->whereDate('paid_on', '<=', $to))
                ->orWhere(fn (Builder $withCampBoss) => $withCampBoss->where('method', 'cash')->whereNull('handed_over_at')->whereDate('paid_on', '<', $from))
                ->orWhere(fn (Builder $notVerified) => $notVerified->whereIn('method', RentalPayment::BANK_METHODS)->whereNull('verified_at')->whereDate('paid_on', '<', $from)))
            ->orderByDesc('paid_on')
            ->orderByDesc('id')
            ->get();
    }

    /**
     * The cheques clients give for renting here, under a contract with
     * units in the property or a short-term rental of its rooms, and the
     * contract cheques settled by cash or transfer in the period or still
     * kept in the office. A contract's cheques cover the whole contract,
     * also where it rents in other properties.
     *
     * @return Collection<int, Cheque>
     */
    private function clientCheques(Property $property, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return Cheque::query()
            ->where(fn (Builder $listed) => $this->listedIn($listed, $from, $to)
                ->orWhere(fn (Builder $settled) => $settled->whereNotNull('settled_by')->where(fn (Builder $when) => $when
                    ->where(fn (Builder $inPeriod) => $inPeriod->whereDate('settled_on', '>=', $from)->whereDate('settled_on', '<=', $to))
                    ->orWhere(fn (Builder $inOffice) => $inOffice->where('custody', 'office')->whereDate('settled_on', '<', $from)))))
            ->where('company_id', $property->company_id)
            ->where('direction', 'received')
            ->whereHasMorph('chequeable', [Contract::class, RoomRental::class], fn (Builder $agreement, string $type) => $type === Contract::class
                ? $agreement->whereHas('lines', fn (Builder $lines) => $lines->where('property_id', $property->id))
                : $agreement->where('property_id', $property->id))
            ->with([...ChequeController::detailRelations(), ...ChequeController::historyRelations()])
            ->orderBy('cheque_date')
            ->orderBy('id')
            ->get();
    }

    /**
     * What the company pays for the property by cheque: its head leases and
     * its maintenance contracts that run during the period or have cheques
     * listed in it, the lease first. Each has its listed cheques and how
     * much is due by the end of the period, was paid in it, has been paid
     * so far and is left to pay.
     *
     * @return list<array<string, mixed>>
     */
    private function agreementsToPay(Property $property, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $runsInPeriod = fn (Builder|HasMany $query, string $starts = 'start_date', string $ends = 'end_date') => $query->whereDate($starts, '<=', $to)->whereDate($ends, '>=', $from);
        $listed = fn (Builder $cheques) => $this->listedIn($cheques, $from, $to);
        $cheques = fn (MorphMany $cheques) => $this->listedIn($cheques, $from, $to)
            ->with([
                'chequeStatus:id,name,slug,color,stage',
                'replacement:id,replaces_id',
                'payment:id,cheque_id,payment_number',
                'rentalPayment:id,cheque_id,receipt_number,status',
                ...ChequeController::historyRelations(),
            ])
            ->orderBy('cheque_date')
            ->orderBy('id');
        $cleared = fn (Builder $cheques) => $cheques->where('status', 'cleared');
        $figures = fn (Builder|HasMany $query) => $query
            ->withSum(['cheques as due_total' => fn (Builder $open) => $open->open()->whereDate('cheque_date', '<=', $to)], 'amount')
            ->withSum(['cheques as paid_in_period' => fn (Builder $paid) => $cleared($paid)->whereDate('cleared_on', '>=', $from)->whereDate('cleared_on', '<=', $to)], 'amount')
            ->withSum(['cheques as paid_total' => $cleared], 'amount')
            ->withSum(['cheques as open_total' => fn (Builder $open) => $open->open()], 'amount')
            ->withMin(['cheques as next_cheque_on' => fn (Builder $open) => $open->open()], 'cheque_date');

        $leases = $figures($property->headLeases())
            ->where(fn (Builder $query) => $query
                ->where(fn (Builder $running) => $runsInPeriod($running->where('status', '!=', 'draft'), 'possession_start_date', 'possession_end_date'))
                ->orWhereHas('cheques', $listed))
            ->with(['landlord:id,name', 'cheques' => $cheques])
            ->orderBy('start_date')
            ->get();

        $contracts = $figures(MaintenanceContract::query()->where('property_id', $property->id))
            ->where(fn (Builder $query) => $query
                ->where(fn (Builder $running) => $runsInPeriod($running->where('status', 'active')))
                ->orWhereHas('cheques', $listed))
            ->with(['cheques' => $cheques])
            ->orderBy('start_date')
            ->get()
            ->sortBy(fn (MaintenanceContract $contract) => array_search($contract->service, MaintenanceContract::SERVICES, true));

        return $leases->concat($contracts)
            ->map(fn (HeadLease|MaintenanceContract $agreement) => $this->agreementDetails($agreement, $property))
            ->values()
            ->all();
    }

    /**
     * One agreement the company pays under, as the money out shows it.
     *
     * @return array<string, mixed>
     */
    private function agreementDetails(HeadLease|MaintenanceContract $agreement, Property $property): array
    {
        $isLease = $agreement instanceof HeadLease;
        $agreement->setRelation('property', $property);
        $agreement->cheques->each(fn (Cheque $cheque) => $cheque->setRelation('chequeable', $agreement));
        $kind = $isLease ? 'head_lease' : 'maintenance_contract';

        return [
            'key' => "{$kind}:{$agreement->id}",
            'kind' => $kind,
            'id' => $agreement->id,
            'number' => $isLease ? $agreement->lease_number : $agreement->contract_number,
            'service' => $isLease ? null : $agreement->service,
            'party' => $isLease ? $agreement->landlord?->only(['id', 'name']) : ['id' => null, 'name' => $agreement->vendor_name],
            'state' => $isLease ? $agreement->status : $agreement->state(),
            'startsOn' => $agreement->start_date->toDateString(),
            'endsOn' => $agreement->end_date->toDateString(),
            'value' => round((float) ($isLease ? $agreement->annual_rent : $agreement->contract_value), 2),
            'paymentsPerYear' => $agreement->payments_per_year,
            'paidPerVisit' => ! $isLease && $agreement->payment_terms === 'per_visit',
            'due' => round((float) $agreement->due_total, 2),
            'paidInPeriod' => round((float) $agreement->paid_in_period, 2),
            'paid' => round((float) $agreement->paid_total, 2),
            'left' => round((float) $agreement->open_total, 2),
            'nextChequeOn' => $agreement->next_cheque_on === null ? null : CarbonImmutable::parse($agreement->next_cheque_on)->toDateString(),
            'cheques' => $agreement->cheques->map(fn (Cheque $cheque) => ChequeController::details($cheque))->all(),
        ];
    }

    /**
     * The maintenance work done here that the company pays for: every bill
     * still unpaid from the period or before, the bills paid in the period,
     * those paid in cash before it not yet settled with an admin, and work
     * finished in the period whose cost is not recorded yet, which can be
     * costed and paid in one go. Unpaid ones first, then the latest.
     *
     * @return Collection<int, MaintenanceJob>
     */
    private function maintenanceBills(Property $property, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        $billDate = DB::raw('coalesce(maintenance_jobs.completed_on, maintenance_jobs.reported_on)');

        return MaintenanceJob::query()
            ->where('property_id', $property->id)
            ->where(fn (Builder $query) => $query
                ->where(fn (Builder $unpaid) => $unpaid->where('amount', '>', 0)->whereNull('paid_on')->whereDate($billDate, '<=', $to))
                ->orWhere(fn (Builder $paid) => $paid->where('amount', '>', 0)->whereDate('paid_on', '>=', $from)->whereDate('paid_on', '<=', $to))
                ->orWhere(fn (Builder $cashToSettle) => $cashToSettle
                    ->where('amount', '>', 0)
                    ->where('payment_method', 'cash')
                    ->whereNull('handed_over_at')
                    ->whereDate('paid_on', '<', $from))
                ->orWhere(fn (Builder $toCost) => $toCost
                    ->where(fn (Builder $noCost) => $noCost->whereNull('amount')->orWhere('amount', 0))
                    ->whereNull('paid_on')
                    ->inStage('completed')
                    ->whereDate('completed_on', '>=', $from)
                    ->whereDate('completed_on', '<=', $to)))
            ->with([...MaintenanceJobController::listRelations(), 'paidBy:id,name', 'handedOverTo:id,name'])
            ->orderByRaw('case when paid_on is null then 0 else 1 end')
            ->orderByDesc(DB::raw('coalesce(maintenance_jobs.paid_on, maintenance_jobs.completed_on, maintenance_jobs.reported_on)'))
            ->orderByDesc('id')
            ->get();
    }

    /**
     * The property's income received (or cancelled) in the period, and
     * cash taken before it not yet handed over, latest first.
     *
     * @return Collection<int, PropertyIncome>
     */
    private function propertyIncomes(Property $property, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return PropertyIncome::query()
            ->where('property_id', $property->id)
            ->where(fn (Builder $query) => $query
                ->where(fn (Builder $inPeriod) => $inPeriod->whereDate('received_on', '>=', $from)->whereDate('received_on', '<=', $to))
                ->orWhere(fn (Builder $withCampBoss) => $withCampBoss
                    ->whereDate('received_on', '<', $from)
                    ->where('status', 'received')
                    ->where('method', 'cash')
                    ->whereNull('handed_over_at')))
            ->with('handedOverTo:id,name')
            ->orderByRaw("case status when 'received' then 0 else 1 end")
            ->orderByDesc('received_on')
            ->orderByDesc('id')
            ->get();
    }

    /**
     * The expenses for the property dated in the period, and those
     * from before it still to pay or paid in cash and not yet settled with
     * an admin: still to pay first, then the latest.
     *
     * @return Collection<int, OtherPayment>
     */
    private function otherPayments(Property $property, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return OtherPayment::query()
            ->where('property_id', $property->id)
            ->where(fn (Builder $query) => $query
                ->where(fn (Builder $inPeriod) => $inPeriod->whereDate('payment_date', '>=', $from)->whereDate('payment_date', '<=', $to))
                ->orWhere(fn (Builder $earlier) => $earlier->whereDate('payment_date', '<', $from)->where(fn (Builder $open) => $open
                    ->where('status', 'pending')
                    ->orWhere(fn (Builder $cashToSettle) => $cashToSettle->where('status', 'paid')->where('method', 'cash')->whereNull('handed_over_at')))))
            ->with('handedOverTo:id,name')
            ->orderByRaw("case status when 'pending' then 0 when 'paid' then 1 else 2 end")
            ->orderByDesc('payment_date')
            ->orderByDesc('id')
            ->get();
    }

    /**
     * Keep the cheques dated in the period, those cashed (or paid) in it
     * whatever their date, and those dated before it that are still to
     * deal with: not yet cleared or cancelled, or bounced and not replaced.
     *
     * @template TQuery of Builder|MorphMany
     *
     * @param  TQuery  $cheques
     * @return TQuery
     */
    private function listedIn(Builder|MorphMany $cheques, CarbonImmutable $from, CarbonImmutable $to): Builder|MorphMany
    {
        return $cheques->where(fn (Builder $query) => $query
            ->where(fn (Builder $inPeriod) => $inPeriod->whereDate('cheque_date', '>=', $from)->whereDate('cheque_date', '<=', $to))
            ->orWhere(fn (Builder $cashed) => $cashed->where('status', 'cleared')->whereDate('cleared_on', '>=', $from)->whereDate('cleared_on', '<=', $to))
            ->orWhere(fn (Builder $earlier) => $earlier
                ->whereDate('cheque_date', '<', $from)
                ->where(fn (Builder $toDealWith) => $toDealWith
                    ->open()
                    ->orWhere(fn (Builder $bounced) => $bounced->where('status', 'bounced')->whereDoesntHave('replacement')))));
    }
}
