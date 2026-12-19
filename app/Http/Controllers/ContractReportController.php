<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\FiltersReports;
use App\Http\Controllers\Concerns\ReadsAgreements;
use App\Models\Company;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The contracts report: every agreement in one list, long and short term
 * with clients and those the company pays on (landlords' leases and
 * maintenance contracts), with what each is worth, what has been paid on it
 * and what is left. It is narrowed by dates, property, kind, where each
 * stands, its monthly amount and name; every figure follows every filter.
 */
class ContractReportController extends Controller
{
    use FiltersReports, ReadsAgreements;

    private const SORTS = ['start', 'end', 'monthly', 'value', 'left', 'party'];

    /**
     * What the period keeps: agreements in force in it, those that began in
     * it, or those that stopped in it.
     */
    private const DATES = ['running', 'started', 'ended'];

    public function index(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Reports/Contracts', ['company' => null]);
        }

        [$period, $filters, $properties] = $this->read($request, $company);
        $agreements = $this->agreements($company, $filters, $period);
        $listed = $this->narrowed($agreements, $filters);

        return Inertia::render('Reports/Contracts', [
            'company' => $this->reportCompany($company),
            'prepared' => $this->preparedBy($company, $request),
            'period' => $period,
            'filters' => $filters,
            'properties' => $properties,
            'facets' => [
                'kind' => $this->facetOptions(array_keys(self::AGREEMENT_KINDS), $this->narrowed($agreements, $filters, 'kind')->countBy('kind')),
                'state' => $this->facetOptions(self::AGREEMENT_STATES, $this->narrowed($agreements, $filters, 'state')->countBy('state')),
            ],
            'totals' => $this->totals($listed),
            'agreements' => $this->pageOf($this->rows($this->sorted($listed, $filters), $properties), $request, $filters['perPage']),
            'downloadLimit' => self::REPORT_DOWNLOAD_LIMIT,
        ]);
    }

    /**
     * Every agreement the filters leave, for the browser to make into a PDF
     * or a spreadsheet in the user's language.
     */
    public function download(Request $request): JsonResponse
    {
        $company = Company::findOrFail($request->user()->company_id);
        [$period, $filters, $properties] = $this->read($request, $company);
        $listed = $this->narrowed($this->agreements($company, $filters, $period), $filters);

        abort_if($listed->count() > self::REPORT_DOWNLOAD_LIMIT, 422, 'Too many contracts for one download.');

        return response()->json(['rows' => $this->rows($this->sorted($listed, $filters), $properties)]);
    }

    /**
     * @return array{0: array<string, mixed>, 1: array<string, mixed>, 2: list<array{id: int, name: string, code: ?string}>}
     */
    private function read(Request $request, Company $company): array
    {
        $properties = $this->propertyOptions($company);
        $period = $this->periodFilter($request);

        return [$period, [
            ...$this->reportFilters($request, ['kind' => array_keys(self::AGREEMENT_KINDS), 'state' => self::AGREEMENT_STATES], self::SORTS, $period, 'desc'),
            'property' => (string) ($this->chosenProperty($request, $properties) ?? ''),
            'direction' => $this->oneOf($request, 'direction', ['in', 'out']),
            'dates' => $this->oneOf($request, 'dates', self::DATES, self::DATES[0]),
        ], $properties];
    }

    /**
     * The agreements the dates and property leave.
     *
     * @param  array<string, mixed>  $filters
     * @param  array{from: ?string, to: ?string}  $period
     * @return Collection<int, array<string, mixed>>
     */
    private function agreements(Company $company, array $filters, array $period): Collection
    {
        return $this->agreementsIn($this->agreementsOf($company, $period, $filters['property'] === '' ? null : (int) $filters['property']), $period, $filters['dates']);
    }

    /**
     * Those the other filters leave, but the one named in `$except`. A draft
     * is not in force yet, so drafts are listed only when asked for.
     *
     * @param  Collection<int, array<string, mixed>>  $agreements
     * @param  array<string, mixed>  $filters
     * @return Collection<int, array<string, mixed>>
     */
    private function narrowed(Collection $agreements, array $filters, ?string $except = null): Collection
    {
        return $agreements->filter(fn (array $agreement) => ($filters['direction'] === '' || $agreement['direction'] === $filters['direction'])
            && ($except === 'kind' || $filters['kind'] === [] || in_array($agreement['kind'], $filters['kind'], true))
            && ($except === 'state' || ($filters['state'] === [] ? $agreement['state'] !== 'draft' : in_array($agreement['state'], $filters['state'], true)))
            && $this->withinAmounts($agreement['monthly'], $filters)
            && $this->matchesSearch($filters['search'], $agreement['party'], $agreement['number']))->values();
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $agreements
     * @param  array<string, mixed>  $filters
     * @return Collection<int, array<string, mixed>>
     */
    private function sorted(Collection $agreements, array $filters): Collection
    {
        $column = match ($filters['sort']) {
            'start' => 'startsOn',
            // One without an end comes after every one with an end.
            'end' => fn (array $agreement) => $agreement['endsOn'] ?? '9999-12-31',
            'left' => fn (array $agreement) => $agreement['left'] ?? 0.0,
            'party' => fn (array $agreement) => mb_strtolower((string) $agreement['party']),
            default => $filters['sort'],
        };

        return $agreements->sortBy('key', SORT_NATURAL)->sortBy($column, SORT_REGULAR, $filters['order'] === 'desc')->values();
    }

    /**
     * What each kind of agreement comes to, then each direction. `monthly`
     * counts only those in force today.
     *
     * @param  Collection<int, array<string, mixed>>  $agreements
     * @return array{count: int, kinds: list<array<string, mixed>>, in: array<string, mixed>, out: array<string, mixed>}
     */
    private function totals(Collection $agreements): array
    {
        $sum = fn (Collection $group) => [
            'count' => $group->count(),
            'running' => $group->filter($this->isInForce(...))->count(),
            'ending' => $group->where('state', 'ending')->count(),
            'units' => (int) $group->sum('units'),
            'monthly' => round($group->filter($this->isInForce(...))->sum('monthly'), 2),
            'value' => round($group->sum('value'), 2),
            'moved' => round($group->sum('moved'), 2),
            'movedInPeriod' => round($group->sum('movedInPeriod'), 2),
            'left' => round($group->sum('left'), 2),
        ];

        return [
            'count' => $agreements->count(),
            'kinds' => collect(self::AGREEMENT_KINDS)
                ->map(fn (string $direction, string $kind) => ['kind' => $kind, 'direction' => $direction, ...$sum($agreements->where('kind', $kind))])
                ->filter(fn (array $kind) => $kind['count'] > 0)
                ->values()
                ->all(),
            'in' => $sum($agreements->where('direction', 'in')),
            'out' => $sum($agreements->where('direction', 'out')),
        ];
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $agreements
     * @param  list<array{id: int, name: string, code: ?string}>  $properties
     * @return Collection<int, array<string, mixed>>
     */
    private function rows(Collection $agreements, array $properties): Collection
    {
        $names = array_column($properties, 'name', 'id');

        return $agreements->map(fn (array $agreement) => [
            ...Arr::except($agreement, ['propertyIds']),
            'href' => match ($agreement['kind']) {
                'contract' => route('contracts.show', $agreement['id']),
                'short_term' => route('rentals.show', $agreement['id']),
                'head_lease' => route('head-leases.show', $agreement['id']),
                'maintenance' => route(MaintenanceContractController::routeName($agreement['service'], 'show'), $agreement['id']),
            },
            'properties' => collect($agreement['propertyIds'])->map(fn (int $id) => $names[$id] ?? null)->filter()->sort()->values()->all(),
        ]);
    }
}
