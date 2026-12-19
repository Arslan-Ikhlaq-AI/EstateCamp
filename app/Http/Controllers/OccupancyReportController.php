<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\FiltersReports;
use App\Http\Controllers\Concerns\ReadsUnitOccupancy;
use App\Models\Company;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The occupancy report: how full the rooms, shops and apartments are on the
 * last day of the period (or today) and over all of its days, what the let
 * ones bring in and the empty ones lose, each property side by side, a year
 * of units let, who holds the most, and every unit with who has it.
 *
 * The period, property and kind of unit decide which units are measured.
 * The other filters (let or empty, how it is let, rent and name) narrow the
 * list of units, since a rate of only empty units would mean nothing.
 */
class OccupancyReportController extends Controller
{
    use FiltersReports, ReadsUnitOccupancy;

    /**
     * Months in the trend, ending with the period's last month.
     */
    private const TREND_MONTHS = 12;

    private const SORTS = ['unit', 'rent', 'days'];

    public function index(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Reports/Occupancy', ['company' => null]);
        }

        [$period, $filters, $properties] = $this->read($request, $company);
        $days = $this->occupancyDays($period);
        $units = $this->units($company, $filters, $period);

        return Inertia::render('Reports/Occupancy', [
            'company' => $this->reportCompany($company),
            'prepared' => $this->preparedBy($company, $request),
            'period' => $period,
            'measured' => ['on' => $days['on']->toDateString(), 'from' => $days['from']->toDateString(), 'to' => $days['to']->toDateString()],
            'filters' => $filters,
            'properties' => $properties,
            'facets' => [
                'state' => $this->facetOptions(self::OCCUPANCY_STATES, $this->narrowed($units, $filters, 'state')->countBy('state')),
                'agreement' => $this->facetOptions(['contract', 'short_term'], $this->narrowed($units, $filters, 'agreement')->whereNotNull('agreement')->countBy('agreement.kind')),
            ],
            'summary' => $this->occupancyTotals($units),
            'kinds' => collect(self::OCCUPANCY_KINDS)
                ->map(fn (string $kind) => ['kind' => $kind, ...$this->occupancyTotals($units->where('kind', $kind))])
                ->filter(fn (array $kind) => $kind['total'] > 0)
                ->values()
                ->all(),
            'byProperty' => $units
                ->groupBy('propertyId')
                ->map(fn (Collection $group, int $id) => ['id' => $id, 'name' => $group->first()['property'], 'code' => $group->first()['propertyCode'], ...$this->occupancyTotals($group)])
                ->values()
                ->all(),
            'clients' => $this->byClient($units),
            'trend' => $this->occupancyTrend($units, $days['on'], self::TREND_MONTHS),
            'units' => $this->pageOf($this->rows($this->sorted($this->narrowed($units, $filters), $filters)), $request, $filters['perPage']),
            'downloadLimit' => self::REPORT_DOWNLOAD_LIMIT,
        ]);
    }

    /**
     * Every unit the filters leave, for the browser to make into a PDF or a
     * spreadsheet in the user's language.
     */
    public function download(Request $request): JsonResponse
    {
        $company = Company::findOrFail($request->user()->company_id);
        [$period, $filters] = $this->read($request, $company);
        $units = $this->narrowed($this->units($company, $filters, $period), $filters);

        abort_if($units->count() > self::REPORT_DOWNLOAD_LIMIT, 422, 'Too many units for one download.');

        return response()->json(['rows' => $this->rows($this->sorted($units, $filters))]);
    }

    /**
     * @return array{0: array<string, mixed>, 1: array<string, mixed>, 2: list<array{id: int, name: string, code: ?string}>}
     */
    private function read(Request $request, Company $company): array
    {
        $properties = $this->propertyOptions($company);
        $period = $this->periodFilter($request, 'this_month');

        return [$period, [
            ...$this->reportFilters($request, ['kind' => self::OCCUPANCY_KINDS, 'state' => self::OCCUPANCY_STATES, 'agreement' => ['contract', 'short_term']], self::SORTS, $period),
            'property' => (string) ($this->chosenProperty($request, $properties) ?? ''),
        ], $properties];
    }

    /**
     * @param  array<string, mixed>  $filters
     * @param  array{from: ?string, to: ?string}  $period
     * @return Collection<int, array<string, mixed>>
     */
    private function units(Company $company, array $filters, array $period): Collection
    {
        return $this->unitsOver($company, $this->occupancyDays($period), $filters['property'] === '' ? null : (int) $filters['property'], $filters['kind'] === [] ? self::OCCUPANCY_KINDS : $filters['kind']);
    }

    /**
     * The units the list's own filters leave, but the one named in
     * `$except`. A unit's rent is what it is let at, or asks for when empty.
     *
     * @param  Collection<int, array<string, mixed>>  $units
     * @param  array<string, mixed>  $filters
     * @return Collection<int, array<string, mixed>>
     */
    private function narrowed(Collection $units, array $filters, ?string $except = null): Collection
    {
        return $units->filter(fn (array $unit) => ($except === 'state' || $filters['state'] === [] || in_array($unit['state'], $filters['state'], true))
            && ($except === 'agreement' || $filters['agreement'] === [] || in_array($unit['agreement']['kind'] ?? null, $filters['agreement'], true))
            && $this->withinAmounts($this->rentOf($unit), $filters)
            && $this->matchesSearch($filters['search'], $unit['number'], $unit['agreement']['client'] ?? null, $unit['agreement']['number'] ?? null))->values();
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $units
     * @param  array<string, mixed>  $filters
     * @return Collection<int, array<string, mixed>>
     */
    private function sorted(Collection $units, array $filters): Collection
    {
        $isDescending = $filters['order'] === 'desc';

        return match ($filters['sort']) {
            'rent' => $units->sortBy($this->rentOf(...), SORT_REGULAR, $isDescending)->values(),
            'days' => $units->sortBy('daysLet', SORT_REGULAR, $isDescending)->values(),
            default => $isDescending ? $units->reverse()->values() : $units,
        };
    }

    /**
     * @param  array<string, mixed>  $unit
     */
    private function rentOf(array $unit): float
    {
        return $unit['state'] === 'occupied' ? $unit['rent'] : ($unit['askingRent'] ?? 0.0);
    }

    /**
     * Who holds units on the day they are read on, those with the most
     * people first.
     *
     * @param  Collection<int, array<string, mixed>>  $units
     * @return list<array<string, mixed>>
     */
    private function byClient(Collection $units): array
    {
        return $units
            ->whereNotNull('agreement')
            ->groupBy('agreement.clientId')
            ->map(fn (Collection $held, int $id) => [
                'id' => $id,
                'name' => $held->first()['agreement']['client'],
                'agreements' => $held->unique(fn (array $unit) => "{$unit['agreement']['kind']}:{$unit['agreement']['id']}")->count(),
                'units' => $held->count(),
                'people' => (int) round($held->sum('people')),
                'rent' => round($held->sum('rent'), 2),
            ])
            ->sortBy([['people', 'desc'], ['units', 'desc'], ['name', 'asc']])
            ->values()
            ->all();
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $units
     * @return Collection<int, array<string, mixed>>
     */
    private function rows(Collection $units): Collection
    {
        return $units->map(fn (array $unit) => [
            ...Arr::except($unit, ['spells', 'people', 'newlyLet', 'freed', 'propertyId', 'propertyCode']),
            'rent' => $this->rentOf($unit),
        ]);
    }
}
