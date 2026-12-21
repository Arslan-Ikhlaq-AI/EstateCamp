<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\HeadLease;
use App\Models\MaintenanceContract;
use App\Models\RentalPayment;
use App\Models\RoomRental;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Every agreement the company has, in one list: those that bring money in
 * (clients' contracts and short-term rentals) and those it pays on
 * (landlords' leases and maintenance contracts), each with its dates, where
 * it stands, what it is worth, what has been paid on it and what is left.
 *
 * Amounts are what is paid, with any VAT. Money counts once it has moved, as
 * in the cash ledger: a cheque once it clears, a short-term bank payment
 * once it is found in the account. A short-term rental has no end, so what
 * it is worth is the rent charged so far. Deposits and commissions are kept
 * out. Kept to one property, a contract renting in several counts for that
 * property's part of its rent.
 */
trait ReadsAgreements
{
    /**
     * The kinds of agreement and which way their money goes.
     */
    public const AGREEMENT_KINDS = ['contract' => 'in', 'short_term' => 'in', 'head_lease' => 'out', 'maintenance' => 'out'];

    /**
     * Where an agreement stands today. `ending` is running, with
     * ENDING_SOON_DAYS or less to go.
     */
    public const AGREEMENT_STATES = ['running', 'ending', 'upcoming', 'ended', 'terminated', 'draft'];

    private const ENDING_SOON_DAYS = 60;

    /**
     * Every agreement of the company, or those at `$propertyId`. `moved` is
     * what has been paid on it up to now and `movedInPeriod` in `$period`.
     *
     * @param  array{from: ?string, to: ?string}  $period
     * @return Collection<int, array<string, mixed>>
     */
    protected function agreementsOf(Company $company, array $period, ?int $propertyId = null): Collection
    {
        $money = $this->agreementMoney($company, ['from' => null, 'to' => null]);
        $inPeriod = $period['from'] === null && $period['to'] === null ? $money : $this->agreementMoney($company, $period);
        $next = $this->nextCheques($company);

        return $this->agreementRows($company, $propertyId)
            ->map(function (array $agreement) use ($money, $inPeriod, $next) {
                ['kind' => $kind, 'id' => $id, 'share' => $share] = $agreement;
                $moved = round(($money[$kind][$id] ?? 0) * $share, 2);

                // A cancelled maintenance contract is worth what was paid before it was stopped.
                $value = $agreement['value'] ?? $moved;
                $nextPayment = $agreement['next'] ?? $next["{$kind}:{$id}"] ?? null;

                return [
                    ...collect($agreement)->except('share')->all(),
                    'key' => "{$kind}-{$id}",
                    'direction' => self::AGREEMENT_KINDS[$kind],
                    'value' => $value,
                    'moved' => $moved,
                    'movedInPeriod' => round(($inPeriod[$kind][$id] ?? 0) * $share, 2),
                    // Nothing records what was paid visit by visit, so what is left is not known.
                    'left' => ($agreement['isPaidPerVisit'] ?? false) ? null : round(max(0, $value - $moved), 2),
                    'next' => in_array($agreement['state'], ['draft', 'terminated'], true) || $nextPayment === null
                        ? null
                        : ['date' => $nextPayment['date'], 'amount' => round($nextPayment['amount'] * $share, 2)],
                ];
            })
            ->values();
    }

    /**
     * Every agreement of the company, or those at `$propertyId`, with its
     * dates and what it is worth, before any money paid on it is read.
     *
     * @return Collection<int, array<string, mixed>>
     */
    protected function agreementRows(Company $company, ?int $propertyId = null): Collection
    {
        return collect()
            ->concat($this->clientContracts($company, $propertyId))
            ->concat($this->shortTermRentals($company, $propertyId))
            ->concat($this->landlordLeases($company, $propertyId))
            ->concat($this->maintenanceContracts($company, $propertyId));
    }

    /**
     * The agreements in force on any day of `$period`, or given `$dates`
     * those that began in it (`started`) or stopped in it (`ended`).
     * Drafts are in force on no day.
     *
     * @param  Collection<int, array<string, mixed>>  $agreements
     * @param  array{from: ?string, to: ?string}  $period
     * @return Collection<int, array<string, mixed>>
     */
    protected function agreementsIn(Collection $agreements, array $period, string $dates = 'running'): Collection
    {
        $from = $period['from'] ?? '0000-01-01';
        $to = $period['to'] ?? '9999-12-31';

        return $agreements->filter(fn (array $agreement) => match ($dates) {
            'started' => $agreement['startsOn'] >= $from && $agreement['startsOn'] <= $to,
            'ended' => $agreement['endsOn'] !== null && $agreement['endsOn'] >= $from && $agreement['endsOn'] <= $to,
            default => $agreement['startsOn'] <= $to && ($agreement['endsOn'] ?? '9999-12-31') >= $from,
        })->values();
    }

    /**
     * Whether an agreement is in force today.
     *
     * @param  array<string, mixed>  $agreement
     */
    protected function isInForce(array $agreement): bool
    {
        return in_array($agreement['state'], ['running', 'ending'], true);
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    private function clientContracts(Company $company, ?int $propertyId): Collection
    {
        return Contract::query()
            ->where('company_id', $company->id)
            ->when($propertyId !== null, fn (Builder $query) => $query->whereHas('lines', fn (Builder $lines) => $lines->where('property_id', $propertyId)))
            ->with(['client' => fn ($query) => $query->withTrashed()->select(['id', 'name']), 'lines'])
            ->get()
            ->map(function (Contract $contract) use ($propertyId) {
                $lines = $propertyId === null ? $contract->lines : $contract->lines->where('property_id', $propertyId);
                $rent = (float) $contract->lines->sum('monthly_rate');
                $lastDay = $contract->status === 'terminated' && $contract->terminated_on
                    ? $contract->end_date->toImmutable()->min($contract->terminated_on->toImmutable()->subDay())
                    : $contract->end_date->toImmutable();
                $day = today()->toImmutable()->max($contract->start_date)->min($contract->end_date);

                return [
                    'kind' => 'contract',
                    'id' => $contract->id,
                    'number' => $contract->contract_number,
                    'party' => $contract->client?->name,
                    'propertyIds' => $lines->pluck('property_id')->unique()->values()->all(),
                    'units' => $lines->count(),
                    'people' => $contract->people_count,
                    'service' => null,
                    'startsOn' => $contract->start_date->toDateString(),
                    'endsOn' => $lastDay->toDateString(),
                    'state' => $this->agreementState($contract->status === 'terminated', $contract->status === 'ended', $contract->status === 'draft', $contract->start_date, $contract->end_date),
                    'paymentsPerYear' => $contract->payments_per_year,
                    'monthly' => round($lines->filter(fn (ContractLine $line) => $line->covers($day))->sum(fn (ContractLine $line) => $this->withVat((float) $line->monthly_rate, $line)), 2),
                    'value' => round($lines->sum(function (ContractLine $line) use ($lastDay) {
                        $until = $line->end_date->toImmutable()->min($lastDay);

                        return $until->lt($line->start_date) ? 0 : $this->withVat((float) $line->monthly_rate * $line->start_date->floatDiffInMonths($until->addDay()), $line);
                    }), 2),
                    'share' => match (true) {
                        $propertyId === null => 1.0,
                        $rent > 0 => (float) $lines->sum('monthly_rate') / $rent,
                        default => $lines->count() / max(1, $contract->lines->count()),
                    },
                ];
            })
            ->toBase();
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    private function shortTermRentals(Company $company, ?int $propertyId): Collection
    {
        return RoomRental::query()
            ->where('company_id', $company->id)
            ->when($propertyId !== null, fn (Builder $query) => $query->where('property_id', $propertyId))
            ->with(['client' => fn ($query) => $query->withTrashed()->select(['id', 'name'])])
            ->withCount(RoomRental::UNIT_KINDS)
            // Read by paidFor(), so where the rent stands follows the money that counts.
            ->withSum(['payments as rent_paid' => fn (Builder $payments) => $payments
                ->where('status', 'cleared')
                ->where('purpose', 'rent')
                ->tap(fn (Builder $payments) => RentalPayment::whereCountsAsRevenue($payments))], 'amount')
            ->get()
            ->map(function (RoomRental $rental) {
                $rental->rent_paid = (float) $rental->rent_paid;
                $standing = $rental->rentStanding();

                return [
                    'kind' => 'short_term',
                    'id' => $rental->id,
                    'number' => $rental->rental_number,
                    'party' => $rental->client?->name,
                    'propertyIds' => [$rental->property_id],
                    'units' => $rental->rooms_count + $rental->apartments_count + $rental->shops_count,
                    'people' => $rental->people_count,
                    'service' => null,
                    'startsOn' => $rental->start_date->toDateString(),
                    'endsOn' => $rental->lastDay()?->toDateString(),
                    'state' => $this->agreementState(false, ! $rental->isActive(), false, $rental->start_date, null),
                    'paymentsPerYear' => 12,
                    'monthly' => $rental->monthlyCharge(),
                    'value' => $standing['due'],
                    'next' => $standing['nextDue'] ? ['date' => $standing['nextDue']->toDateString(), 'amount' => $standing['nextDueAmount']] : null,
                    'share' => 1.0,
                ];
            })
            ->toBase();
    }

    /**
     * The landlords' leases, from the day the company holds the property to
     * the day it gives it back, free months included. A terminated lease
     * keeps no date, so it counts up to the last day its cleared cheques
     * paid for.
     *
     * @return Collection<int, array<string, mixed>>
     */
    private function landlordLeases(Company $company, ?int $propertyId): Collection
    {
        return HeadLease::query()
            ->where('company_id', $company->id)
            ->when($propertyId !== null, fn (Builder $query) => $query->where('property_id', $propertyId))
            ->with(['landlord' => fn ($query) => $query->withTrashed()->select(['id', 'name'])])
            ->withMax(['cheques as paid_through' => fn ($cheques) => $cheques->where('purpose', 'rent')->where('status', 'cleared')], 'period_end')
            ->get()
            ->map(function (HeadLease $lease) {
                $isTerminated = $lease->status === 'terminated';
                [$heldFrom, $heldUntil] = $lease->possessionPeriod();
                $paidThrough = $this->paidThrough($lease);
                $rentUntil = $isTerminated ? $lease->end_date->toImmutable()->min($paidThrough) : $lease->end_date->toImmutable();

                return [
                    'kind' => 'head_lease',
                    'id' => $lease->id,
                    'number' => $lease->lease_number,
                    'party' => $lease->landlord?->name,
                    'propertyIds' => [$lease->property_id],
                    'units' => null,
                    'people' => null,
                    'service' => null,
                    'startsOn' => $heldFrom->toDateString(),
                    'endsOn' => ($isTerminated ? $heldFrom->max($rentUntil) : $heldUntil)->toDateString(),
                    'state' => $this->agreementState($isTerminated, $lease->status === 'expired', $lease->status === 'draft', $heldFrom, $heldUntil),
                    'paymentsPerYear' => $lease->payments_per_year,
                    'monthly' => round((float) $lease->annual_rent / 12, 2),
                    'value' => $rentUntil->lt($lease->start_date) ? 0.0 : round((float) $lease->annual_rent / 12 * $lease->start_date->floatDiffInMonths($rentUntil->addDay()), 2),
                    'share' => 1.0,
                ];
            })
            ->toBase();
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    private function maintenanceContracts(Company $company, ?int $propertyId): Collection
    {
        return MaintenanceContract::query()
            ->where('company_id', $company->id)
            ->when($propertyId !== null, fn (Builder $query) => $query->where('property_id', $propertyId))
            ->withMax(['cheques as paid_through' => fn ($cheques) => $cheques->where('purpose', 'rent')->where('status', 'cleared')], 'period_end')
            ->get()
            ->map(function (MaintenanceContract $contract) {
                $isCancelled = $contract->status === 'cancelled';

                return [
                    'kind' => 'maintenance',
                    'id' => $contract->id,
                    'number' => $contract->contract_number,
                    'party' => $contract->vendor_name,
                    'propertyIds' => [$contract->property_id],
                    'units' => null,
                    'people' => null,
                    'service' => $contract->service,
                    'startsOn' => $contract->start_date->toDateString(),
                    'endsOn' => ($isCancelled ? $contract->end_date->toImmutable()->min($this->paidThrough($contract)) : $contract->end_date)->toDateString(),
                    'state' => $this->agreementState($isCancelled, false, false, $contract->start_date, $contract->end_date),
                    'paymentsPerYear' => $contract->payment_terms === 'per_visit' ? null : $contract->payments_per_year,
                    'isPaidPerVisit' => $contract->payment_terms === 'per_visit' && ! $isCancelled,
                    'monthly' => round((float) $contract->contract_value / $contract->termMonths(), 2),
                    'value' => $isCancelled ? null : round((float) $contract->contract_value, 2),
                    'share' => 1.0,
                ];
            })
            ->toBase();
    }

    /**
     * The last day the cleared cheques paid for, or the day it started when
     * none cleared.
     */
    private function paidThrough(HeadLease|MaintenanceContract $agreement): CarbonImmutable
    {
        return CarbonImmutable::parse($agreement->paid_through ?? $agreement->start_date)->startOfDay();
    }

    private function agreementState(bool $isTerminated, bool $hasEnded, bool $isDraft, CarbonInterface $startsOn, ?CarbonInterface $endsOn): string
    {
        return match (true) {
            $isTerminated => 'terminated',
            $isDraft => 'draft',
            $hasEnded, $endsOn?->lt(today()) ?? false => 'ended',
            $startsOn->gt(today()) => 'upcoming',
            $endsOn?->lte(today()->addDays(self::ENDING_SOON_DAYS)) ?? false => 'ending',
            default => 'running',
        };
    }

    private function withVat(float $amount, ContractLine $line): float
    {
        return round($amount, 2) + round($amount * (float) $line->vat_rate / 100, 2);
    }

    /**
     * What was paid on each agreement in `$period`, by kind and id. A client
     * payment counts for the contract of each invoice it settled, and what
     * it paid beyond them for the contract it was collected for.
     *
     * @param  array{from: ?string, to: ?string}  $period
     * @return array<string, array<int, float>>
     */
    private function agreementMoney(Company $company, array $period): array
    {
        $payments = fn () => $this->wherePeriod(DB::table('payments')
            ->where('payments.company_id', $company->id)
            ->where('payments.status', 'cleared'), 'payments.received_on', $period);
        $settled = $payments()
            ->join('payment_allocations', 'payment_allocations.payment_id', '=', 'payments.id')
            ->join('invoices', 'invoices.id', '=', 'payment_allocations.invoice_id')
            ->whereNotNull('invoices.contract_id')
            ->groupBy('invoices.contract_id')
            ->selectRaw('invoices.contract_id as agreement_id, sum(payment_allocations.amount) as total')
            ->pluck('total', 'agreement_id');
        $allocated = DB::table('payment_allocations')->groupBy('payment_id')->selectRaw('payment_id, sum(amount) as amount');
        $credit = $payments()
            ->leftJoinSub($allocated, 'allocated', 'allocated.payment_id', '=', 'payments.id')
            ->whereNotNull('payments.contract_id')
            ->whereRaw('payments.amount > coalesce(allocated.amount, 0)')
            ->groupBy('payments.contract_id')
            ->selectRaw('payments.contract_id as agreement_id, sum(payments.amount - coalesce(allocated.amount, 0)) as total')
            ->pluck('total', 'agreement_id');
        $cheques = fn (string $type) => $this->wherePeriod(DB::table('cheques')
            ->where('company_id', $company->id)
            ->where('chequeable_type', $type)
            ->where('direction', 'issued')
            ->where('purpose', 'rent')
            ->where('status', 'cleared'), 'cleared_on', $period)
            ->groupBy('chequeable_id')
            ->selectRaw('chequeable_id, sum(amount) as total')
            ->pluck('total', 'chequeable_id')
            ->map(fn (mixed $total) => (float) $total)
            ->all();

        return [
            'contract' => $settled->keys()->concat($credit->keys())->unique()
                ->mapWithKeys(fn (int $id) => [$id => (float) ($settled[$id] ?? 0) + (float) ($credit[$id] ?? 0)])
                ->all(),
            'short_term' => $this->wherePeriod(DB::table('rental_payments')
                ->where('company_id', $company->id)
                ->where('status', 'cleared')
                ->where('purpose', 'rent')
                ->tap(fn (QueryBuilder $receipts) => RentalPayment::whereCountsAsRevenue($receipts)), 'paid_on', $period)
                ->groupBy('room_rental_id')
                ->selectRaw('room_rental_id, sum(amount) as total')
                ->pluck('total', 'room_rental_id')
                ->map(fn (mixed $total) => (float) $total)
                ->all(),
            'head_lease' => $cheques('head_lease'),
            'maintenance' => $cheques('maintenance_contract'),
        ];
    }

    /**
     * The next cheque still to clear on each agreement, by kind and id
     * (`head_lease:3`). One whose date has passed comes first, as it is late.
     *
     * @return Collection<string, array{date: string, amount: float}>
     */
    private function nextCheques(Company $company): Collection
    {
        return DB::table('cheques')
            ->where('company_id', $company->id)
            ->whereIn('chequeable_type', ['contract', 'head_lease', 'maintenance_contract'])
            ->where('purpose', 'rent')
            ->whereIn('status', ['pending', 'received', 'issued', 'deposited'])
            ->orderByDesc('cheque_date')
            ->orderByDesc('id')
            ->get(['chequeable_type', 'chequeable_id', 'cheque_date', 'amount'])
            // The last row kept for a key is its earliest cheque.
            ->mapWithKeys(fn (object $cheque) => [
                ($cheque->chequeable_type === 'maintenance_contract' ? 'maintenance' : $cheque->chequeable_type).":{$cheque->chequeable_id}" => [
                    'date' => substr((string) $cheque->cheque_date, 0, 10),
                    'amount' => (float) $cheque->amount,
                ],
            ]);
    }
}
