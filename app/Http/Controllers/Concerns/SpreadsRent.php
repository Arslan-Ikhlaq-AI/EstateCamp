<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\HeadLease;
use App\Models\RoomRental;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * The standard rent of each agreement: its rent for every month it runs,
 * however it is paid. Rent paid twice a year is a sixth of each payment
 * every month. Rent counts as it is agreed, whether it has been paid yet or
 * not, with any VAT, so over a whole agreement it comes to what is paid.
 *
 * A month of rent runs from the day of the month the agreement started and
 * counts in the calendar month it begins in, so six months of rent are six
 * equal months. Only a last month cut short counts for its share of days.
 */
trait SpreadsRent
{
    /**
     * The contracts and short-term rentals charging rent between `$from`
     * and `$to`, or their part at `$propertyId`.
     *
     * @return Collection<int, array<string, mixed>>
     */
    protected function standardRentIn(Company $company, CarbonImmutable $from, CarbonImmutable $to, ?int $propertyId): Collection
    {
        $client = fn ($query) => $query->withTrashed()->select(['id', 'name']);

        $contracts = Contract::query()
            ->where('company_id', $company->id)
            ->whereIn('status', ['active', 'ended', 'terminated'])
            // One marked terminated without a date cannot be placed in time.
            ->where(fn (Builder $query) => $query->whereNot('status', 'terminated')->orWhereDate('terminated_on', '>', $from))
            ->whereDate('start_date', '<=', $to)
            ->whereDate('end_date', '>=', $from)
            ->with([
                'client' => $client,
                'lines' => fn ($lines) => $lines->when($propertyId !== null, fn ($lines) => $lines->where('property_id', $propertyId)),
            ])
            ->get()
            ->filter(fn (Contract $contract) => $contract->lines->isNotEmpty())
            ->map(fn (Contract $contract) => $this->contractRentByMonth($contract, $from, $to));

        $rentals = RoomRental::query()
            ->where('company_id', $company->id)
            ->when($propertyId !== null, fn (Builder $query) => $query->where('property_id', $propertyId))
            ->whereDate('start_date', '<=', $to)
            ->where(fn (Builder $query) => $query->whereNull('moved_out_on')->orWhereDate('moved_out_on', '>', $from))
            ->with(['client' => $client])
            ->get()
            ->map(fn (RoomRental $rental) => [
                'key' => "short_term-{$rental->id}",
                'kind' => 'short_term',
                'agreementId' => $rental->id,
                'agreement' => $rental->rental_number,
                'party' => $rental->client?->name,
                'propertyIds' => [$rental->property_id],
                'paymentsPerYear' => 12,
                'monthlyRent' => $rental->monthlyCharge(),
                'months' => collect($rental->rentPeriods($to))
                    ->filter(fn (array $period) => $period['start']->gte($from))
                    ->mapWithKeys(fn (array $period) => [$period['start']->format('Y-m') => $period['amount']])
                    ->all(),
            ]);

        return $this->chargingOnly($contracts->toBase()->concat($rentals));
    }

    /**
     * The landlords' leases charging rent between `$from` and `$to`. The
     * landlord's free months are outside the lease's dates, so they cost
     * nothing. A terminated lease keeps no date, so it counts up to the
     * last day its cleared cheques paid for.
     *
     * @return Collection<int, array<string, mixed>>
     */
    protected function standardRentOut(Company $company, CarbonImmutable $from, CarbonImmutable $to, ?int $propertyId): Collection
    {
        return $this->chargingOnly(HeadLease::query()
            ->where('company_id', $company->id)
            ->whereNot('status', 'draft')
            ->when($propertyId !== null, fn (Builder $query) => $query->where('property_id', $propertyId))
            ->whereDate('start_date', '<=', $to)
            ->whereDate('end_date', '>=', $from)
            ->with(['landlord' => fn ($query) => $query->withTrashed()->select(['id', 'name'])])
            ->withMax(['cheques as paid_through' => fn ($cheques) => $cheques->where('purpose', 'rent')->where('status', 'cleared')], 'period_end')
            ->get()
            ->filter(fn (HeadLease $lease) => $lease->status !== 'terminated' || $lease->paid_through !== null)
            ->map(function (HeadLease $lease) use ($from, $to) {
                $lastDay = $lease->status === 'terminated' ? $lease->end_date->min($lease->paid_through) : $lease->end_date;
                $yearlyRent = (float) $lease->annual_rent;

                return [
                    'key' => "head_lease-{$lease->id}",
                    'kind' => 'head_lease',
                    'agreementId' => $lease->id,
                    'agreement' => $lease->lease_number,
                    'party' => $lease->landlord?->name,
                    'propertyIds' => [$lease->property_id],
                    'paymentsPerYear' => $lease->payments_per_year,
                    'monthlyRent' => round($yearlyRent / 12, 2),
                    // Rounded as a running total, so twelve months come to the year's rent exactly.
                    'months' => collect($this->rentMonthsBegun($lease->start_date, $lastDay, $from, $to))
                        ->mapWithKeys(fn (array $month) => [$month['start']->format('Y-m') => $month['isWhole']
                            ? round(round($yearlyRent * ($month['index'] + 1) / 12, 2) - round($yearlyRent * $month['index'] / 12, 2), 2)
                            : round($yearlyRent / 12 * $this->shareOfMonth($month, $month['start'], $month['end']), 2)])
                        ->all(),
                ];
            })
            ->toBase());
    }

    /**
     * @return array<string, mixed>
     */
    private function contractRentByMonth(Contract $contract, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $lastDay = $contract->status === 'terminated' ? $contract->end_date->min($contract->terminated_on->copy()->subDay()) : $contract->end_date;
        $months = [];

        foreach ($this->rentMonthsBegun($contract->start_date, $lastDay, $from, $to) as $month) {
            $months[$month['start']->format('Y-m')] = round($contract->lines->sum(function (ContractLine $line) use ($month) {
                $rent = round((float) $line->monthly_rate * $this->shareOfMonth($month, $line->start_date, $line->end_date), 2);

                return $rent + round($rent * (float) $line->vat_rate / 100, 2);
            }), 2);
        }

        return [
            'key' => "contract-{$contract->id}",
            'kind' => 'contract',
            'agreementId' => $contract->id,
            'agreement' => $contract->contract_number,
            'party' => $contract->client?->name,
            'propertyIds' => $contract->lines->pluck('property_id')->unique()->values()->all(),
            'paymentsPerYear' => $contract->payments_per_year,
            'monthlyRent' => $months === [] ? 0.0 : max($months),
            'months' => $months,
        ];
    }

    /**
     * The months of rent of an agreement from `$start` to `$lastDay` that
     * begin between `$from` and `$to`: which month of the agreement each is,
     * its first and last day, its last day were it whole, and whether it is.
     *
     * @return list<array{index: int, start: CarbonImmutable, end: CarbonImmutable, fullEnd: CarbonImmutable, isWhole: bool}>
     */
    private function rentMonthsBegun(CarbonInterface $start, CarbonInterface $lastDay, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $start = $start->toImmutable()->startOfDay();
        $lastDay = $lastDay->toImmutable()->startOfDay();
        $index = max(0, ($from->year - $start->year) * 12 + $from->month - $start->month);
        $months = [];

        for (; ($begins = $start->addMonthsNoOverflow($index))->lte($to) && $begins->lte($lastDay); $index++) {
            $fullEnd = $start->addMonthsNoOverflow($index + 1)->subDay();
            $months[] = ['index' => $index, 'start' => $begins, 'end' => $fullEnd->min($lastDay), 'fullEnd' => $fullEnd, 'isWhole' => $fullEnd->lte($lastDay)];
        }

        return $months;
    }

    /**
     * How much of a month of rent the days from `$from` to `$to` take: all
     * of it, none, or their share of its days.
     *
     * @param  array{start: CarbonImmutable, end: CarbonImmutable, fullEnd: CarbonImmutable}  $month
     */
    private function shareOfMonth(array $month, CarbonInterface $from, CarbonInterface $to): float
    {
        $first = $month['start']->max($from);
        $last = $month['end']->min($to);

        if ($first->gt($last)) {
            return 0.0;
        }

        return ($first->diffInDays($last) + 1) / ($month['start']->diffInDays($month['fullEnd']) + 1);
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $agreements
     * @return Collection<int, array<string, mixed>>
     */
    private function chargingOnly(Collection $agreements): Collection
    {
        return $agreements->filter(fn (array $agreement) => array_sum($agreement['months']) > 0)->values();
    }
}
