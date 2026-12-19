<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Company;
use App\Models\Property;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;

/**
 * The filters the contracts, occupancy, staff salaries and overall summary
 * reports read from the query string, and the pages of their lists. Anything
 * unknown or unreadable is dropped, so a stale or hand-edited link still opens.
 */
trait FiltersReports
{
    use FiltersByPeriod, ListsRecords, PreparesReports;

    /**
     * Page sizes the reports' lists offer; the first is the default.
     */
    private const REPORT_PAGE_SIZES = [25, 50, 100];

    /**
     * The most lines one download holds.
     */
    private const REPORT_DOWNLOAD_LIMIT = 20000;

    /**
     * The search, the chosen `$facets`, the smallest and largest amount, the
     * sorting (`$sorts`, the first the default) and the page size.
     *
     * @param  array<string, list<string>|null>  $facets
     * @param  list<string>  $sorts
     * @param  array{value: string}  $period
     * @return array<string, mixed>
     */
    protected function reportFilters(Request $request, array $facets, array $sorts, array $period, string $order = 'asc'): array
    {
        $amount = fn (string $key) => is_string($value = $request->query($key)) && preg_match('/^\d{1,12}(\.\d{1,2})?$/', $value) ? $value : '';
        $perPage = $request->integer('perPage');

        return [
            ...$this->listFilters($request, $facets),
            'period' => $period['value'],
            'min' => $amount('min'),
            'max' => $amount('max'),
            'sort' => $this->oneOf($request, 'sort', $sorts, $sorts[0]),
            'order' => $this->oneOf($request, 'order', ['asc', 'desc'], $order),
            'perPage' => in_array($perPage, self::REPORT_PAGE_SIZES, true) ? $perPage : self::REPORT_PAGE_SIZES[0],
        ];
    }

    /**
     * @param  list<string>  $allowed
     */
    protected function oneOf(Request $request, string $key, array $allowed, string $default = ''): string
    {
        $value = $request->query($key);

        return is_string($value) && in_array($value, $allowed, true) ? $value : $default;
    }

    /**
     * The properties a report can be kept to.
     *
     * @return list<array{id: int, name: string, code: ?string}>
     */
    protected function propertyOptions(Company $company): array
    {
        return $company->properties()->orderBy('name')->get(['id', 'name', 'code'])
            ->map(fn (Property $property) => $property->only(['id', 'name', 'code']))
            ->all();
    }

    /**
     * The chosen property's id, or null for all of them.
     *
     * @param  list<array{id: int, name: string, code: ?string}>  $options
     */
    protected function chosenProperty(Request $request, array $options): ?int
    {
        $id = $request->integer('property');

        return in_array($id, array_column($options, 'id'), true) ? $id : null;
    }

    /**
     * Whether `$search` is in any of `$texts`, ignoring case.
     */
    protected function matchesSearch(string $search, ?string ...$texts): bool
    {
        return $search === '' || str_contains(mb_strtolower(implode(' ', array_filter($texts))), mb_strtolower($search));
    }

    /**
     * Whether `$amount` is between the chosen smallest and largest amounts.
     *
     * @param  array{min: string, max: string}  $filters
     */
    protected function withinAmounts(float $amount, array $filters): bool
    {
        return ($filters['min'] === '' || $amount >= (float) $filters['min']) && ($filters['max'] === '' || $amount <= (float) $filters['max']);
    }

    /**
     * The page of `$rows` the request asks for.
     *
     * @param  Collection<int, array<string, mixed>>  $rows
     * @return LengthAwarePaginator<int, array<string, mixed>>
     */
    protected function pageOf(Collection $rows, Request $request, int $perPage): LengthAwarePaginator
    {
        $page = LengthAwarePaginator::resolveCurrentPage();

        return (new LengthAwarePaginator($rows->forPage($page, $perPage)->values(), $rows->count(), $perPage, $page, ['path' => $request->url()]))->withQueryString();
    }
}
