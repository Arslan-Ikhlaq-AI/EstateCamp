<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Company;
use App\Models\ContractLine;
use App\Models\RoomRental;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * This month's rent of each property: estimated, received and pending, as
 * the property pages show it and the dashboard adds it up, so the two
 * always agree.
 */
trait ReadsMonthlyRent
{
    use ReadsPropertyMoney;

    /**
     * Each property's rent for this month: what the contracts and short-term
     * rentals running here charge a month, what was received this month
     * (contract money shared by each property's part of the rent), and what
     * is still pending of the expected rent.
     *
     * @param  list<int>  $propertyIds
     * @return array<int, array{expected: float, received: float, pending: float}>
     */
    protected function rentThisMonth(Company $company, array $propertyIds): array
    {
        $from = CarbonImmutable::today()->startOfMonth();
        $to = $from->endOfMonth();
        ['contracts' => $contractRent, 'shortTerm' => $shortTermRent] = $this->runningRent($propertyIds, $from, $to);

        // The extra payments a company counts as revenue are not rent, so they stay out here.
        $received = $this->propertyMoney($company, $from->toDateString(), $to->toDateString())
            ->where('side', 'revenue')
            ->whereNotIn('kind', self::EXTRA_MONEY_KINDS['revenue'])
            ->groupBy('property')
            ->map(fn (Collection $money) => $money->sum('amount'));

        return collect($propertyIds)->mapWithKeys(function (int $id) use ($contractRent, $shortTermRent, $received) {
            $expected = round((float) ($contractRent[$id] ?? 0) + (float) ($shortTermRent[$id] ?? 0), 2);
            $paid = round((float) ($received[$id] ?? 0), 2);

            return [$id => ['expected' => $expected, 'received' => $paid, 'pending' => round(max(0, $expected - $paid), 2)]];
        })->all();
    }

    /**
     * What the contracts and the short-term rentals running between `$from`
     * and `$to` charge a month in each property, by property id. Draft
     * contracts and those terminated before `$from` charge nothing.
     *
     * @param  list<int>  $propertyIds
     * @return array{contracts: Collection<int, mixed>, shortTerm: Collection<int, mixed>}
     */
    protected function runningRent(array $propertyIds, CarbonImmutable $from, CarbonImmutable $to): array
    {
        return [
            'contracts' => ContractLine::query()
                ->whereIn('property_id', $propertyIds)
                ->whereDate('start_date', '<=', $to)
                ->whereDate('end_date', '>=', $from)
                ->whereHas('contract', fn (Builder $contracts) => $contracts
                    ->whereNot('status', 'draft')
                    ->where(fn (Builder $running) => $running->whereNull('terminated_on')->orWhereDate('terminated_on', '>', $from)))
                ->groupBy('property_id')
                ->selectRaw('property_id, sum(monthly_rate) as total')
                ->pluck('total', 'property_id'),
            'shortTerm' => RoomRental::query()
                ->whereIn('property_id', $propertyIds)
                ->whereDate('start_date', '<=', $to)
                ->where(fn (Builder $running) => $running->whereNull('moved_out_on')->orWhereDate('moved_out_on', '>', $from))
                ->groupBy('property_id')
                ->selectRaw('property_id, sum(monthly_rent) as total')
                ->pluck('total', 'property_id'),
        ];
    }
}
