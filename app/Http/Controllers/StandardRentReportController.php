<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\FiltersRentReports;
use App\Http\Controllers\Concerns\SpreadsRent;
use App\Models\Company;
use App\Models\Property;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Rent spread evenly over the months it is for: rent paid in January for
 * six months is a sixth of it in each of them (see SpreadsRent). The
 * standard rent report (`in`) lists what tenants' contracts and short-term
 * rentals come to each month; the other (`out`) lists the landlords'
 * leases. It covers whole months, coming ones too. The rent collection
 * report has the same rent on the days it was paid.
 */
class StandardRentReportController extends Controller
{
    use FiltersRentReports, SpreadsRent;

    public function index(Request $request, string $flow): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Reports/StandardRent', ['company' => null, 'flow' => $flow]);
        }

        $properties = $this->reportProperties($company);
        $period = $this->wholeMonths($request);
        $filters = $this->rentFilters($request, $flow, $properties, $period);
        $agreements = $this->agreements($company, $flow, $filters, $period);
        $page = LengthAwarePaginator::resolveCurrentPage();

        return Inertia::render('Reports/StandardRent', [
            ...$this->rentReportProps($request, $company, $flow, $properties, $period, $filters),
            'totals' => $this->totals($agreements, $flow),
            'months' => $this->byMonth($agreements, $flow, $period),
            'agreements' => (new LengthAwarePaginator(
                $this->rows($agreements->forPage($page, $filters['perPage']), $properties),
                $agreements->count(),
                $filters['perPage'],
                $page,
                ['path' => $request->url()],
            ))->withQueryString(),
        ]);
    }

    /**
     * Every agreement the filters leave, for the browser to make into a PDF
     * or a spreadsheet in the user's language.
     */
    public function download(Request $request, string $flow): JsonResponse
    {
        $company = Company::findOrFail($request->user()->company_id);
        $properties = $this->reportProperties($company);
        $period = $this->wholeMonths($request);
        $agreements = $this->agreements($company, $flow, $this->rentFilters($request, $flow, $properties, $period), $period);

        abort_if($agreements->count() > self::DOWNLOAD_LIMIT, 422, 'Too many agreements for one download.');

        return response()->json(['rows' => $this->rows($agreements, $properties)]);
    }

    /**
     * The chosen period, widened to whole months, as the rent is by the
     * month. It always has a first and last month: short-term rentals have
     * no end, so all time falls back to this month.
     *
     * @return array{value: string, name: string, kind: string, from: string, to: string, default: string}
     */
    private function wholeMonths(Request $request): array
    {
        $default = 'this_month';
        $period = $this->periodFilter($request, $default);

        if ($period['from'] === null) {
            $period = [...$this->resolvePeriod($default), 'value' => '', 'default' => $default];
        }

        return [
            ...$period,
            'from' => CarbonImmutable::parse($period['from'])->startOfMonth()->toDateString(),
            'to' => CarbonImmutable::parse($period['to'])->endOfMonth()->toDateString(),
        ];
    }

    /**
     * The agreements charging rent in the period that the filters leave, by
     * kind, the highest rent first.
     *
     * @param  array<string, mixed>  $filters
     * @param  array{from: string, to: string}  $period
     * @return Collection<int, array<string, mixed>>
     */
    private function agreements(Company $company, string $flow, array $filters, array $period): Collection
    {
        $range = [CarbonImmutable::parse($period['from']), CarbonImmutable::parse($period['to'])];
        $propertyId = $filters['property'] === '' ? null : (int) $filters['property'];
        $search = mb_strtolower($filters['search']);

        return ($flow === 'in' ? $this->standardRentIn($company, ...[...$range, $propertyId]) : $this->standardRentOut($company, ...[...$range, $propertyId]))
            ->when($filters['kind'] !== '', fn (Collection $agreements) => $agreements->where('kind', $filters['kind']))
            ->when($search !== '', fn (Collection $agreements) => $agreements->filter(fn (array $agreement) => str_contains(mb_strtolower("{$agreement['party']} {$agreement['agreement']}"), $search)))
            ->map(fn (array $agreement) => [...$agreement, 'amount' => round(array_sum($agreement['months']), 2)])
            ->sortBy([
                fn (array $a, array $b) => array_search($a['kind'], self::RENT_KINDS[$flow], true) <=> array_search($b['kind'], self::RENT_KINDS[$flow], true),
                ['amount', 'desc'],
                ['party', 'asc'],
                ['key', 'asc'],
            ])
            ->values();
    }

    /**
     * How many agreements and how much rent, for each kind and altogether.
     *
     * @param  Collection<int, array<string, mixed>>  $agreements
     * @return array{kinds: list<array{kind: string, count: int, amount: float}>, count: int, amount: float}
     */
    private function totals(Collection $agreements, string $flow): array
    {
        return [
            'kinds' => array_map(fn (string $kind) => [
                'kind' => $kind,
                'count' => $agreements->where('kind', $kind)->count(),
                'amount' => round($agreements->where('kind', $kind)->sum('amount'), 2),
            ], self::RENT_KINDS[$flow]),
            'count' => $agreements->count(),
            'amount' => round($agreements->sum('amount'), 2),
        ];
    }

    /**
     * The rent of every month of the period, by kind and altogether.
     *
     * @param  Collection<int, array<string, mixed>>  $agreements
     * @param  array{from: string, to: string}  $period
     * @return list<array<string, mixed>>
     */
    private function byMonth(Collection $agreements, string $flow, array $period): array
    {
        $byKind = $agreements->groupBy('kind');
        $months = [];

        for ($month = CarbonImmutable::parse($period['from']); $month->toDateString() <= $period['to']; $month = $month->addMonth()) {
            $key = $month->format('Y-m');
            $kinds = collect(self::RENT_KINDS[$flow])->mapWithKeys(fn (string $kind) => [
                $kind => round(($byKind[$kind] ?? collect())->sum(fn (array $agreement) => $agreement['months'][$key] ?? 0), 2),
            ]);
            $months[] = ['month' => $key, ...$kinds->all(), 'amount' => round($kinds->sum(), 2)];
        }

        return $months;
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $agreements
     * @param  Collection<int, Property>  $properties
     * @return Collection<int, array<string, mixed>>
     */
    private function rows(Collection $agreements, Collection $properties): Collection
    {
        $names = $properties->pluck('name', 'id');

        return $agreements->values()->map(fn (array $agreement) => [
            ...collect($agreement)->except(['propertyIds', 'months'])->all(),
            'monthCount' => count($agreement['months']),
            'properties' => collect($agreement['propertyIds'])->map(fn (int $id) => $names->get($id))->filter()->sort()->values()->all(),
        ]);
    }
}
