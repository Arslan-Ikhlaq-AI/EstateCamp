<?php

namespace App\Http\Controllers\Concerns;

use App\Http\Controllers\DashboardController;
use App\Models\Contract;
use App\Models\HeadLease;
use App\Models\MaintenanceContract;
use App\Models\Property;
use App\Models\PropertyDocument;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;

/**
 * Whether each property's paperwork is up to date: its head lease, the
 * contracts of the clients renting in it, its maintenance contracts and the
 * documents filed for it.
 *
 * A lease or contract is followed to the newest one after it (a renewal, or
 * another one for the same thing), so only the newest counts, and a renewal
 * still in draft counts as renewed. What is left is overdue once it has
 * ended, and expiring when it ends within EXPIRY_WARNING_DAYS. Terminated
 * leases and contracts and cancelled maintenance contracts were stopped on
 * purpose and do not count. Every document counts by its own expiry date.
 */
trait ChecksPropertyCompliance
{
    /**
     * What has run out and what runs out soon at each property, soonest first.
     *
     * @param  Collection<int, Property>  $properties
     * @return array<int, array{overdue: list<array<string, mixed>>, expiring: list<array<string, mixed>>}>
     */
    protected function propertyCompliance(Collection $properties): array
    {
        $propertyIds = $properties->modelKeys();
        $today = CarbonImmutable::today();
        $warnUntil = $today->addDays(DashboardController::EXPIRY_WARNING_DAYS);

        $deadlines = collect([
            ...$this->leaseDeadlines($properties),
            ...$this->contractDeadlines($propertyIds),
            ...$this->maintenanceDeadlines($propertyIds),
            ...$this->documentDeadlines($propertyIds, $warnUntil),
        ])
            ->filter(fn (array $deadline) => $deadline['date']->lte($warnUntil))
            ->sortBy(fn (array $deadline) => $deadline['date']->toDateString())
            ->groupBy('property');

        $describe = fn (Collection $deadlines) => $deadlines
            ->map(fn (array $deadline) => [...Arr::except($deadline, ['property', 'id', 'vendor']), 'date' => $deadline['date']->toDateString()])
            ->values()
            ->all();

        return collect($propertyIds)->mapWithKeys(function (int $id) use ($deadlines, $today, $describe) {
            [$overdue, $expiring] = collect($deadlines->get($id, []))->partition(fn (array $deadline) => $deadline['date']->lt($today));

            return [$id => ['overdue' => $describe($overdue), 'expiring' => $describe($expiring)]];
        })->all();
    }

    /**
     * When each leased property's lease runs out: the latest end among its
     * head leases (when the property is handed back, after any free months),
     * or the lease end entered on the property when that is
     * later (or it has no head lease).
     *
     * @param  Collection<int, Property>  $properties
     * @return list<array{property: int, kind: string, id: ?int, name: ?string, date: CarbonImmutable}>
     */
    private function leaseDeadlines(Collection $properties): array
    {
        $leased = $properties->where('ownership_type', 'leased');

        $leases = HeadLease::query()
            ->whereIn('property_id', $leased->modelKeys())
            ->whereNot('status', 'terminated')
            ->get(['id', 'property_id', 'lease_number', 'end_date', 'possession_end_date'])
            ->groupBy('property_id');

        // Leases saved without their hand-back date, such as the demo data's, run to their end date.
        $endOf = fn (HeadLease $lease) => $lease->possession_end_date ?? $lease->end_date;

        return $leased
            ->map(function (Property $property) use ($leases, $endOf) {
                $latest = collect($leases->get($property->id, []))->sortByDesc(fn (HeadLease $lease) => $endOf($lease)->toDateString())->first();
                [$id, $name, $end] = [$latest?->id, $latest?->lease_number, $latest ? $endOf($latest) : null];

                if ($property->lease_end_date && (! $end || $property->lease_end_date->gt($end))) {
                    [$id, $name, $end] = [null, null, $property->lease_end_date];
                }

                return $end ? ['property' => $property->id, 'kind' => 'lease', 'id' => $id, 'name' => $name, 'date' => $end->toImmutable()] : null;
            })
            ->filter()
            ->values()
            ->all();
    }

    /**
     * When each client's contract in each property runs out: the latest
     * end among the client's contracts renting there. A client whose newest
     * contract is still a draft is renewing.
     *
     * @param  list<int>  $propertyIds
     * @return list<array{property: int, kind: string, id: int, name: string, client: ?string, date: CarbonImmutable}>
     */
    private function contractDeadlines(array $propertyIds): array
    {
        return Contract::query()
            ->whereNot('status', 'terminated')
            ->whereHas('lines', fn (Builder $lines) => $lines->whereIn('property_id', $propertyIds))
            ->with([
                'client:id,name',
                'lines' => fn ($lines) => $lines->whereIn('property_id', $propertyIds)->select(['id', 'contract_id', 'property_id']),
            ])
            ->get(['id', 'client_id', 'contract_number', 'status', 'end_date'])
            ->flatMap(fn (Contract $contract) => $contract->lines->pluck('property_id')->unique()->map(fn (int $propertyId) => ['property' => $propertyId, 'contract' => $contract]))
            ->groupBy(fn (array $held) => $held['property'].':'.$held['contract']->client_id)
            ->map(fn (Collection $held) => $held->sortByDesc(fn (array $one) => $one['contract']->end_date->toDateString())->first())
            ->reject(fn (array $newest) => $newest['contract']->status === 'draft')
            ->map(fn (array $newest) => [
                'property' => $newest['property'],
                'kind' => 'contract',
                'id' => $newest['contract']->id,
                'name' => $newest['contract']->contract_number,
                'client' => $newest['contract']->client?->name,
                'date' => $newest['contract']->end_date->toImmutable(),
            ])
            ->values()
            ->all();
    }

    /**
     * When each maintenance service at each property runs out: the latest
     * end among its maintenance contracts for that service.
     *
     * @param  list<int>  $propertyIds
     * @return list<array{property: int, kind: string, id: int, name: string, vendor: ?string, service: string, date: CarbonImmutable}>
     */
    private function maintenanceDeadlines(array $propertyIds): array
    {
        return MaintenanceContract::query()
            ->whereIn('property_id', $propertyIds)
            ->whereNot('status', 'cancelled')
            ->get(['id', 'property_id', 'service', 'contract_number', 'vendor_name', 'end_date'])
            ->groupBy(fn (MaintenanceContract $contract) => $contract->property_id.':'.$contract->service)
            ->map(fn (Collection $contracts) => $contracts->sortByDesc(fn (MaintenanceContract $contract) => $contract->end_date->toDateString())->first())
            ->map(fn (MaintenanceContract $contract) => [
                'property' => $contract->property_id,
                'kind' => 'amc',
                'id' => $contract->id,
                'name' => $contract->contract_number,
                'vendor' => $contract->vendor_name,
                'service' => $contract->service,
                'date' => $contract->end_date->toImmutable(),
            ])
            ->values()
            ->all();
    }

    /**
     * The documents that have expired or expire by `$warnUntil`.
     *
     * @param  list<int>  $propertyIds
     * @return list<array{property: int, kind: string, name: ?string, type: string, date: CarbonImmutable}>
     */
    private function documentDeadlines(array $propertyIds, CarbonImmutable $warnUntil): array
    {
        return PropertyDocument::query()
            ->whereIn('property_id', $propertyIds)
            ->whereDate('expires_on', '<=', $warnUntil)
            ->get(['id', 'property_id', 'document_type', 'title', 'expires_on'])
            ->map(fn (PropertyDocument $document) => [
                'property' => $document->property_id,
                'kind' => 'document',
                'name' => $document->title,
                'type' => $document->document_type,
                'date' => $document->expires_on->toImmutable(),
            ])
            ->all();
    }
}
