<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Company;
use App\Models\Property;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;

/**
 * What the four rent reports share. Rent comes in from tenants, on a
 * contract (long term) or a short-term rental, or goes out to landlords on
 * their leases. Each report covers one of the two, and is narrowed by
 * period, property, kind of tenant and name.
 */
trait FiltersRentReports
{
    use FiltersByPeriod, ListsRecords, PreparesReports;

    /**
     * The kinds of agreement rent moves on, by direction.
     */
    public const RENT_KINDS = [
        'in' => ['contract', 'short_term'],
        'out' => ['head_lease'],
    ];

    /**
     * Page sizes the reports' lists offer; the first is the default.
     */
    private const ROWS_PER_PAGE = [25, 50, 100];

    /**
     * The most lines one download holds.
     */
    private const DOWNLOAD_LIMIT = 20000;

    /**
     * The chosen filters as the URL carries them; anything unknown is
     * dropped, so a stale or hand-edited link still opens.
     *
     * @param  Collection<int, Property>  $properties
     * @param  array{value: string}  $period
     * @return array{search: string, perPage: int, period: string, property: string, kind: string}
     */
    protected function rentFilters(Request $request, string $flow, Collection $properties, array $period): array
    {
        $perPage = $request->integer('perPage');
        $kind = $request->query('kind');

        return [
            ...$this->listFilters($request, []),
            'perPage' => in_array($perPage, self::ROWS_PER_PAGE, true) ? $perPage : self::ROWS_PER_PAGE[0],
            'period' => $period['value'],
            'property' => (string) ($properties->firstWhere('id', $request->integer('property'))?->id ?? ''),
            'kind' => count(self::RENT_KINDS[$flow]) > 1 && in_array($kind, self::RENT_KINDS[$flow], true) ? $kind : '',
        ];
    }

    /**
     * @return Collection<int, Property>
     */
    protected function reportProperties(Company $company): Collection
    {
        return $company->properties()->orderBy('name')->get(['id', 'name', 'code']);
    }

    /**
     * What every page of the rent reports is given besides its figures.
     *
     * @param  Collection<int, Property>  $properties
     * @param  array<string, mixed>  $period
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    protected function rentReportProps(Request $request, Company $company, string $flow, Collection $properties, array $period, array $filters): array
    {
        return [
            'flow' => $flow,
            'company' => $this->reportCompany($company),
            'prepared' => $this->preparedBy($company, $request),
            'period' => $period,
            'filters' => $filters,
            'properties' => $properties->map(fn (Property $property) => $property->only(['id', 'name', 'code']))->all(),
            'downloadLimit' => self::DOWNLOAD_LIMIT,
        ];
    }
}
