<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Company;
use App\Models\Contract;
use App\Models\RentalPayment;
use App\Models\RoomRental;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * This month's rent of each property, as the property pages show it and the
 * dashboard adds it up, so the two always agree. It is read two ways:
 *
 * - Estimated: what falls due this month, the contract cheques dated in it
 *   and the short-term rent charged in it. Received and pending are the two
 *   parts of it, so they always add up to it.
 * - Standard: what the month is worth however it is paid. Six months paid at
 *   once in January are due in January, but are a month's rent in each of the six.
 */
trait ReadsMonthlyRent
{
    use SharesContractMoney, SpreadsAgreements;

    /**
     * Each property's rent for this month. `received` is how much of the
     * estimated rent has come in, whichever day it was paid, and
     * `standardPaid` how much of the standard rent has, counting rent paid
     * ahead in earlier months.
     *
     * @param  list<int>  $propertyIds
     * @return array<int, array{estimated: float, received: float, pending: float, standard: float, standardPaid: float}>
     */
    protected function rentThisMonth(Company $company, array $propertyIds): array
    {
        $from = CarbonImmutable::today()->startOfMonth();
        $to = $from->endOfMonth();
        $cheques = $this->rentChequesOf($company, $propertyIds, $from, $to);
        $due = $this->dueAmong($cheques, $company, $propertyIds, $from, $to)->groupBy('property');
        $standard = $this->standardClientRent($company, $from, $to, count($propertyIds) === 1 ? $propertyIds[0] : null);
        $paidShares = $this->paidShares($cheques, $to);

        return collect($propertyIds)->mapWithKeys(function (int $id) use ($due, $standard, $paidShares) {
            $here = $due->get($id, collect());
            $estimated = round((float) $here->sum('amount'), 2);
            $received = round((float) $here->sum('received'), 2);
            $standardOf = fn (string $category) => $standard->where('category', $category)
                ->mapWithKeys(fn (array $agreement) => [$agreement['id'] => array_sum($agreement['parts'][$id] ?? [])]);
            $contracts = $standardOf('client_payment');
            // A short-term rental is paid month by month, so its rent due is its standard rent.
            $shortTermPaid = (float) $here->where('kind', 'rental')->sum('received');

            return [$id => [
                'estimated' => $estimated,
                'received' => $received,
                'pending' => round(max(0, $estimated - $received), 2),
                'standard' => round((float) $contracts->sum() + (float) $standardOf('rental_payment')->sum(), 2),
                'standardPaid' => round((float) $contracts->map(fn (float $rent, int $contract) => $rent * ($paidShares[$contract] ?? 0))->sum() + $shortTermPaid, 2),
            ]];
        })->all();
    }

    /**
     * The rent falling due between `$from` and `$to`, as the estimated rent
     * reads it: each contract cheque dated in between (each property's part
     * of it) and the short-term rent charged in between, each with how much
     * of it has come in.
     *
     * @param  list<int>  $propertyIds
     * @return Collection<int, array{kind: string, property: int, amount: float, received: float}>
     */
    protected function rentDueBetween(Company $company, array $propertyIds, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return $this->dueAmong($this->rentChequesOf($company, $propertyIds, $from, $to), $company, $propertyIds, $from, $to);
    }

    /**
     * Of the contracts' rent cheques, those dated between `$from` and `$to`,
     * with the short-term rent charged in between.
     *
     * @param  Collection<int, array<string, mixed>>  $cheques  from rentChequesOf()
     * @param  list<int>  $propertyIds
     * @return Collection<int, array<string, mixed>>
     */
    private function dueAmong(Collection $cheques, Company $company, array $propertyIds, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return $cheques
            ->filter(fn (array $cheque) => $cheque['date']->betweenIncluded($from, $to))
            ->concat($this->shortTermRentDue($company, $propertyIds, $from, $to))
            ->values();
    }

    /**
     * The contracts' rent cheques dated between `$from` and `$to` or paying
     * for days in between, each property with its part of the contract's
     * money. Cancelled cheques, those handed back unpaid, bounced ones
     * already replaced and those dated after the contract was terminated are
     * no longer due. One settled by cash or transfer counts as received.
     *
     * @param  list<int>  $propertyIds
     * @return Collection<int, array{kind: string, contract: int, property: int, date: CarbonImmutable, start: CarbonImmutable, amount: float, received: float}>
     */
    private function rentChequesOf(Company $company, array $propertyIds, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return DB::table('cheques')
            ->join('contracts', fn (JoinClause $join) => $join->on('contracts.id', '=', 'cheques.chequeable_id')->where('cheques.chequeable_type', (new Contract)->getMorphClass()))
            ->joinSub($this->contractShares($company), 'shares', 'shares.contract_id', '=', 'contracts.id')
            ->whereNull('contracts.deleted_at')
            ->where('cheques.company_id', $company->id)
            ->where('cheques.direction', 'received')
            ->where('cheques.purpose', 'rent')
            ->whereIn('contracts.status', ['active', 'ended', 'terminated'])
            ->whereIn('shares.property_id', $propertyIds)
            ->where(fn (QueryBuilder $query) => $query->whereNotIn('cheques.status', ['cancelled', 'returned'])->orWhereNotNull('cheques.settled_by'))
            ->where(fn (QueryBuilder $query) => $query->whereNull('contracts.terminated_on')->orWhereColumn('cheques.cheque_date', '<=', 'contracts.terminated_on'))
            ->whereNotExists(fn (QueryBuilder $query) => $query->selectRaw('1')->from('cheques as replacements')->whereColumn('replacements.replaces_id', 'cheques.id'))
            ->where(fn (QueryBuilder $query) => $query
                ->where(fn (QueryBuilder $dated) => $dated->whereDate('cheques.cheque_date', '>=', $from)->whereDate('cheques.cheque_date', '<=', $to))
                ->orWhere(fn (QueryBuilder $covers) => $covers->whereDate('cheques.period_start', '<=', $to)->whereDate('cheques.period_end', '>=', $from)))
            ->get(['contracts.id as contract_id', 'shares.property_id', 'shares.share', 'cheques.cheque_date', 'cheques.period_start', 'cheques.amount', 'cheques.status', 'cheques.settled_by'])
            ->map(function (object $cheque) {
                $amount = (float) $cheque->amount * (float) $cheque->share;

                return [
                    'kind' => 'contract',
                    'contract' => (int) $cheque->contract_id,
                    'property' => (int) $cheque->property_id,
                    'date' => CarbonImmutable::parse($cheque->cheque_date),
                    'start' => CarbonImmutable::parse($cheque->period_start ?? $cheque->cheque_date),
                    'amount' => $amount,
                    'received' => $cheque->status === 'cleared' || $cheque->settled_by !== null ? $amount : 0.0,
                ];
            });
    }

    /**
     * The short-term rent charged between `$from` and `$to`. What a renter
     * paid settles their oldest months first, so only what is left after the
     * earlier months counts here. A bank payment counts once an admin has
     * found it in the account.
     *
     * @param  list<int>  $propertyIds
     * @return Collection<int, array{kind: string, property: int, amount: float, received: float}>
     */
    private function shortTermRentDue(Company $company, array $propertyIds, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return RoomRental::query()
            ->where('company_id', $company->id)
            ->whereIn('property_id', $propertyIds)
            ->whereDate('start_date', '<=', $to)
            ->where(fn (Builder $query) => $query->whereNull('moved_out_on')->orWhereDate('moved_out_on', '>', $from))
            ->withSum(['payments as rent_received' => fn (Builder $payments) => RentalPayment::whereCountsAsRevenue($payments->where('status', 'cleared')->where('purpose', 'rent'))], 'amount')
            ->get()
            ->toBase()
            ->map(function (RoomRental $rental) use ($from, $to) {
                [$earlier, $thisMonth] = collect($rental->rentPeriods($to))->partition(fn (array $period) => $period['start']->lt($from));
                $amount = (float) $thisMonth->sum('amount');

                return [
                    'kind' => 'rental',
                    'property' => $rental->property_id,
                    'amount' => $amount,
                    'received' => min($amount, max(0.0, (float) $rental->rent_received - (float) $earlier->sum('amount'))),
                ];
            });
    }

    /**
     * How much of each contract's month beginning by `$to` is paid, from 0
     * to 1, by contract id: that of the cheque paying for that month, which
     * may have been cashed months ago.
     *
     * @param  Collection<int, array<string, mixed>>  $cheques  from rentChequesOf()
     * @return Collection<int, float>
     */
    private function paidShares(Collection $cheques, CarbonImmutable $to): Collection
    {
        return $cheques->filter(fn (array $cheque) => $cheque['start']->lte($to))->groupBy('contract')->map(function (Collection $cheques) {
            $latest = $cheques->max('start');
            $paying = $cheques->filter(fn (array $cheque) => $cheque['start']->equalTo($latest));
            $total = (float) $paying->sum('amount');

            return $total > 0 ? (float) $paying->sum('received') / $total : 0.0;
        });
    }

    /**
     * The standard rent of the contracts and the short-term rentals for the
     * months beginning between `$from` and `$to`, by property id, as in the
     * Standard report: a month's rent for every month they run, however many
     * months were paid at once, with any VAT.
     *
     * @param  list<int>  $propertyIds
     * @return array{contracts: Collection<int, float>, shortTerm: Collection<int, float>}
     */
    protected function standardRent(Company $company, array $propertyIds, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $agreements = $this->standardClientRent($company, $from, $to, count($propertyIds) === 1 ? $propertyIds[0] : null);
        $rentOf = fn (string $category) => collect($propertyIds)->mapWithKeys(fn (int $id) => [
            $id => round((float) $agreements->where('category', $category)->sum(fn (array $agreement) => array_sum($agreement['parts'][$id] ?? [])), 2),
        ]);

        return ['contracts' => $rentOf('client_payment'), 'shortTerm' => $rentOf('rental_payment')];
    }
}
