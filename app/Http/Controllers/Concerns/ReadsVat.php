<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Commission;
use App\Models\Company;
use App\Models\Contract;
use App\Models\ExtraIncome;
use App\Models\HeadLease;
use App\Models\PropertyIncome;
use App\Models\RoomRental;
use App\Models\VatEntry;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\MorphTo;

/**
 * The VAT collected on money coming in and paid to landlords, as the VAT
 * list and the VAT and expenses report read it.
 */
trait ReadsVat
{
    /**
     * The company's VAT that counts, at one property when given.
     *
     * @return Builder<VatEntry>
     */
    protected function vatQuery(Company $company, ?int $propertyId = null): Builder
    {
        return VatEntry::query()
            ->counted()
            ->where('company_id', $company->id)
            ->when($propertyId !== null, fn (Builder $query) => $query->where('property_id', $propertyId));
    }

    /**
     * Keep the VAT whose property, number, or payer or landlord has `$search` in it.
     *
     * @param  Builder<VatEntry>  $query
     * @return Builder<VatEntry>
     */
    protected function searchVat(Builder $query, string $search): Builder
    {
        $like = "%{$search}%";
        $columns = [
            Contract::class => ['contract_number', 'client'],
            RoomRental::class => ['rental_number', 'client'],
            Commission::class => ['commission_number', 'client'],
            HeadLease::class => ['lease_number', 'landlord'],
        ];

        return $query->when($search !== '', fn (Builder $query) => $query->where(fn (Builder $query) => $query
            ->whereHas('property', fn (Builder $properties) => $properties->whereLike('name', $like)->orWhereLike('code', $like))
            ->orWhereHasMorph('source', array_keys($columns), fn (Builder $sources, string $type) => $sources
                ->where(fn (Builder $sources) => $sources->whereLike($columns[$type][0], $like)->orWhereHas($columns[$type][1], fn (Builder $parties) => $parties->whereLike('name', $like))))
            ->orWhereHasMorph('source', [PropertyIncome::class, ExtraIncome::class], fn (Builder $sources) => $sources
                ->where(fn (Builder $sources) => $sources->whereLike('income_number', $like)->orWhereLike('title', $like)->orWhereLike('received_from', $like)))));
    }

    /**
     * What vatDetails() reads, for eager loading.
     *
     * @return array<string, mixed>
     */
    protected static function vatRelations(): array
    {
        return [
            'property' => fn ($query) => $query->select(['id', 'name', 'code']),
            'source' => fn (MorphTo $source) => $source->morphWith([
                Contract::class => ['client:id,name'],
                RoomRental::class => ['client:id,name'],
                Commission::class => ['client:id,name'],
                HeadLease::class => ['landlord:id,name'],
            ]),
        ];
    }

    /**
     * One year's or payment's VAT as the lists show it.
     *
     * @return array<string, mixed>
     */
    protected static function vatDetails(VatEntry $entry): array
    {
        $source = $entry->source;

        [$number, $party] = match (true) {
            $source instanceof Contract => [$source->contract_number, $source->client?->name],
            $source instanceof RoomRental => [$source->rental_number, $source->client?->name],
            $source instanceof Commission => [$source->commission_number, $source->client?->name],
            $source instanceof HeadLease => [$source->lease_number, $source->landlord?->name],
            $source instanceof PropertyIncome, $source instanceof ExtraIncome => [$source->income_number, $source->received_from ?? $source->title],
            default => [null, null],
        };

        return [
            'id' => $entry->id,
            'kind' => $entry->source_type,
            'sourceId' => $source?->getKey(),
            'number' => $number,
            'party' => $party,
            'property' => $entry->property?->only(['id', 'name', 'code']),
            'direction' => $entry->direction,
            'isYearly' => $entry->isYearly(),
            'year' => $entry->year_number,
            'start' => $entry->period_start->toDateString(),
            'end' => $entry->period_end->toDateString(),
            'basis' => $entry->basis,
            'rate' => $entry->rate === null ? null : (float) $entry->rate,
            'base' => (float) $entry->base_amount,
            'amount' => (float) $entry->amount,
            'settledOn' => $entry->settled_on?->toDateString(),
        ];
    }

    /**
     * What `$query` comes to: VAT received, paid to landlords, the
     * difference, and what has yet to be received and paid.
     *
     * @param  Builder<VatEntry>  $query
     * @return array{in: float, out: float, net: float, inToCome: float, outToCome: float}
     */
    protected function vatFigures(Builder $query): array
    {
        $sums = (clone $query)->toBase()
            ->groupBy('direction')
            ->selectRaw('direction, sum(case when settled_on is null then 0 else amount end) as settled, sum(case when settled_on is null then amount else 0 end) as to_come')
            ->get()
            ->keyBy('direction');
        $figure = fn (string $direction, string $column) => round((float) ($sums->get($direction)?->{$column} ?? 0), 2);

        return [
            'in' => $figure('in', 'settled'),
            'out' => $figure('out', 'settled'),
            'net' => round($figure('in', 'settled') - $figure('out', 'settled'), 2),
            'inToCome' => $figure('in', 'to_come'),
            'outToCome' => $figure('out', 'to_come'),
        ];
    }
}
