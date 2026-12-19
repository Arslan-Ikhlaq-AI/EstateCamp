<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Company;
use App\Models\Contract;
use App\Models\HeadLease;
use App\Models\MaintenanceContract;
use App\Models\RoomRental;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * The standard money of each agreement: what it comes to for every month it
 * runs, however it is paid. Rent paid three times a year is a fourth of each
 * payment every month. It counts as it is agreed, whether it has been paid
 * yet or not, with any VAT, so over a whole agreement it comes to what is paid.
 *
 * A month runs from the day of the month the agreement started and counts in
 * the calendar month it begins in, so six months of rent are six equal
 * months. Only a last month cut short counts for its share of days.
 *
 * Each agreement has its `parts`: the amount for each month (`Y-m`) at each
 * property. `category` is the cash ledger's for the money paid on it.
 */
trait SpreadsAgreements
{
    /**
     * Every agreement with money for a month beginning between `$from` and
     * `$to`, or its part at `$propertyId`.
     *
     * @return Collection<int, array{key: string, category: string, id: int, number: string, party: ?string, paymentsPerYear: ?int, monthly: float, parts: array<int, array<string, float>>}>
     */
    protected function standardAgreements(Company $company, CarbonImmutable $from, CarbonImmutable $to, ?int $propertyId): Collection
    {
        return collect()
            ->concat($this->standardClientRent($company, $from, $to, $propertyId))
            ->concat($this->standardLandlordRent($company, $from, $to, $propertyId))
            ->concat($this->standardMaintenance($company, $from, $to, $propertyId))
            ->filter(fn (array $agreement) => collect($agreement['parts'])->flatten()->sum() > 0)
            ->values();
    }

    /**
     * Clients' contracts and short-term rentals.
     *
     * @return Collection<int, array<string, mixed>>
     */
    private function standardClientRent(Company $company, CarbonImmutable $from, CarbonImmutable $to, ?int $propertyId): Collection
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
            ->map(fn (Contract $contract) => $this->standardContract($contract, $from, $to));

        $rentals = RoomRental::query()
            ->where('company_id', $company->id)
            ->when($propertyId !== null, fn (Builder $query) => $query->where('property_id', $propertyId))
            ->whereDate('start_date', '<=', $to)
            ->where(fn (Builder $query) => $query->whereNull('moved_out_on')->orWhereDate('moved_out_on', '>', $from))
            ->with(['client' => $client])
            ->get()
            ->map(fn (RoomRental $rental) => [
                'key' => "rental_payment-{$rental->id}",
                'category' => 'rental_payment',
                'id' => $rental->id,
                'number' => $rental->rental_number,
                'party' => $rental->client?->name,
                'paymentsPerYear' => 12,
                'monthly' => $rental->monthlyCharge(),
                'parts' => [$rental->property_id => collect($rental->rentPeriods($to))
                    ->filter(fn (array $period) => $period['start']->gte($from))
                    ->mapWithKeys(fn (array $period) => [$period['start']->format('Y-m') => $period['amount']])
                    ->all()],
            ]);

        return $contracts->toBase()->concat($rentals);
    }

    /**
     * The landlords' leases. The landlord's free months are outside the
     * lease's dates, so they cost nothing. A terminated lease keeps no date,
     * so it counts up to the last day its cleared cheques paid for.
     *
     * @return Collection<int, array<string, mixed>>
     */
    private function standardLandlordRent(Company $company, CarbonImmutable $from, CarbonImmutable $to, ?int $propertyId): Collection
    {
        return HeadLease::query()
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
                    'key' => "landlord_rent-{$lease->id}",
                    'category' => 'landlord_rent',
                    'id' => $lease->id,
                    'number' => $lease->lease_number,
                    'party' => $lease->landlord?->name,
                    'paymentsPerYear' => $lease->payments_per_year,
                    'monthly' => round($yearlyRent / 12, 2),
                    // Rounded as a running total, so twelve months come to the year's rent exactly.
                    'parts' => [$lease->property_id => collect($this->monthsBegun($lease->start_date, $lastDay, $from, $to))
                        ->mapWithKeys(fn (array $month) => [$month['start']->format('Y-m') => $month['isWhole']
                            ? round(round($yearlyRent * ($month['index'] + 1) / 12, 2) - round($yearlyRent * $month['index'] / 12, 2), 2)
                            : round($yearlyRent / 12 * $this->shareOfMonth($month, $month['start'], $month['end']), 2)])
                        ->all()],
                ];
            })
            ->toBase();
    }

    /**
     * Maintenance contracts, their value divided over the months of the
     * term. A cancelled one keeps no date either, so it counts as far as its
     * cleared cheques paid for.
     *
     * @return Collection<int, array<string, mixed>>
     */
    private function standardMaintenance(Company $company, CarbonImmutable $from, CarbonImmutable $to, ?int $propertyId): Collection
    {
        return MaintenanceContract::query()
            ->where('company_id', $company->id)
            ->when($propertyId !== null, fn (Builder $query) => $query->where('property_id', $propertyId))
            ->whereDate('start_date', '<=', $to)
            ->whereDate('end_date', '>=', $from)
            ->withMax(['cheques as paid_through' => fn ($cheques) => $cheques->where('purpose', 'rent')->where('status', 'cleared')], 'period_end')
            ->get()
            ->filter(fn (MaintenanceContract $contract) => $contract->status !== 'cancelled' || $contract->paid_through !== null)
            ->map(function (MaintenanceContract $contract) use ($from, $to) {
                $value = (float) $contract->contract_value;
                $term = $this->monthsBegun($contract->start_date, $contract->end_date, $contract->start_date->toImmutable(), $contract->end_date->toImmutable());
                $length = array_sum(array_map(fn (array $month) => $this->shareOfMonth($month, $month['start'], $month['end']), $term));
                $lastDay = $contract->status === 'cancelled' ? $contract->end_date->toImmutable()->min($contract->paid_through) : $contract->end_date->toImmutable();
                $months = [];
                $begun = 0.0;

                // Rounded as a running total, so the term comes to the contract's value exactly.
                foreach ($term as $month) {
                    $before = $begun;
                    $begun += $this->shareOfMonth($month, $month['start'], $month['end']);

                    if ($month['start']->gte($from) && $month['start']->lte($to) && $month['start']->lte($lastDay)) {
                        $months[$month['start']->format('Y-m')] = round(round($value * $begun / $length, 2) - round($value * $before / $length, 2), 2);
                    }
                }

                return [
                    'key' => "maintenance_contract-{$contract->id}",
                    'category' => 'maintenance_contract',
                    'id' => $contract->id,
                    'number' => $contract->contract_number,
                    'party' => $contract->vendor_name,
                    'paymentsPerYear' => $contract->payment_terms === 'per_visit' ? null : $contract->payments_per_year,
                    'monthly' => round($value / $length, 2),
                    'parts' => [$contract->property_id => $months],
                ];
            })
            ->toBase();
    }

    /**
     * @return array<string, mixed>
     */
    private function standardContract(Contract $contract, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $lastDay = $contract->status === 'terminated' ? $contract->end_date->min($contract->terminated_on->copy()->subDay()) : $contract->end_date;
        $parts = [];
        $months = [];

        foreach ($this->monthsBegun($contract->start_date, $lastDay, $from, $to) as $month) {
            $key = $month['start']->format('Y-m');

            foreach ($contract->lines as $line) {
                $rent = round((float) $line->monthly_rate * $this->shareOfMonth($month, $line->start_date, $line->end_date), 2);
                $charge = $rent + round($rent * (float) $line->vat_rate / 100, 2);

                $parts[$line->property_id][$key] = round(($parts[$line->property_id][$key] ?? 0) + $charge, 2);
                $months[$key] = round(($months[$key] ?? 0) + $charge, 2);
            }
        }

        return [
            'key' => "client_payment-{$contract->id}",
            'category' => 'client_payment',
            'id' => $contract->id,
            'number' => $contract->contract_number,
            'party' => $contract->client?->name,
            'paymentsPerYear' => $contract->payments_per_year,
            'monthly' => $months === [] ? 0.0 : max($months),
            'parts' => $parts,
        ];
    }

    /**
     * The months of an agreement from `$start` to `$lastDay` that
     * begin between `$from` and `$to`: which month of the agreement each is,
     * its first and last day, its last day were it whole, and whether it is.
     *
     * @return list<array{index: int, start: CarbonImmutable, end: CarbonImmutable, fullEnd: CarbonImmutable, isWhole: bool}>
     */
    private function monthsBegun(CarbonInterface $start, CarbonInterface $lastDay, CarbonImmutable $from, CarbonImmutable $to): array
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
     * How much of a month the days from `$from` to `$to` take: all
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
}
