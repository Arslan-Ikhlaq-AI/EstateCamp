<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\FiltersReports;
use App\Http\Controllers\Concerns\ReadsStandardMoney;
use App\Models\Company;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The standard income and expenditure report: the income report's statement
 * with the money of agreements divided evenly over the months it is for, so
 * any month shows its own rent from clients, its own rent to landlords and
 * its own part of the maintenance contracts, however they are paid (see
 * SpreadsAgreements). Everything paid month by month, such as bills,
 * salaries and other expenses, counts when it was paid. Beside each figure
 * is what actually moved in the same months.
 *
 * It covers whole months, coming ones too.
 */
class StandardReportController extends Controller
{
    use FiltersReports, ReadsStandardMoney;

    public function index(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Reports/Standard', ['company' => null]);
        }

        $withSalaries = Gate::allows('salaries.view');
        $categories = $this->statementCategories($company, $withSalaries);
        $properties = $this->propertyOptions($company);
        $period = $this->wholeMonths($request);
        $filters = $this->filters($request, $categories, $properties, $period);
        $propertyId = $filters['property'] === '' ? null : (int) $filters['property'];
        $months = $this->statementMonths($period);

        $entries = $this->standardMoney($company, $withSalaries, $propertyId, $months);
        $shown = $filters['category'] === [] ? $categories : array_values(array_intersect($categories, $filters['category']));
        $inPeriod = $entries->whereBetween('month', [substr($period['from'], 0, 7), substr($period['to'], 0, 7)]);
        $chosen = $inPeriod->whereIn('category', $shown);
        $lines = $this->lines($chosen);

        return Inertia::render('Reports/Standard', [
            'company' => $this->reportCompany($company),
            'prepared' => $this->preparedBy($company, $request),
            'period' => $period,
            'hasComingMonths' => $period['to'] > today()->endOfMonth()->toDateString(),
            'filters' => $filters,
            'propertyOptions' => $properties,
            'facets' => ['category' => $this->facetOptions($categories, $inPeriod->groupBy('category')->map(fn (Collection $of) => array_sum(array_slice($this->totalsOf($of), 0, 2))))],
            'statement' => collect($shown)
                ->mapWithKeys(fn (string $category) => [$category => $this->totalsOf($chosen->where('category', $category))])
                ->all(),
            'types' => $lines,
            'months' => $this->byMonth($entries->whereIn('category', $shown), $months, $shown),
            'properties' => $propertyId === null ? $this->byProperty($chosen, $properties) : [],
            'agreements' => $this->pageOf($this->agreementRows($chosen, $properties, $filters['search']), $request, $filters['perPage']),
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
        $categories = $this->statementCategories($company, Gate::allows('salaries.view'));
        $properties = $this->propertyOptions($company);
        $period = $this->wholeMonths($request);
        $filters = $this->filters($request, $categories, $properties, $period);
        $entries = $this->agreementEntries($company, $filters['property'] === '' ? null : (int) $filters['property'], CarbonImmutable::parse($period['from']), CarbonImmutable::parse($period['to']))
            ->when($filters['category'] !== [], fn (Collection $entries) => $entries->whereIn('category', $filters['category']));
        $rows = $this->agreementRows($entries, $properties, $filters['search']);

        abort_if($rows->count() > self::REPORT_DOWNLOAD_LIMIT, 422, 'Too many agreements for one download.');

        return response()->json(['agreements' => $rows]);
    }

    /**
     * The chosen period, widened to whole months, as agreements count by the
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
     * @param  list<string>  $categories
     * @param  list<array{id: int, name: string, code: ?string}>  $properties
     * @param  array{value: string}  $period
     * @return array<string, mixed>
     */
    private function filters(Request $request, array $categories, array $properties, array $period): array
    {
        return [
            ...collect($this->reportFilters($request, ['category' => $categories], ['amount'], $period))->only(['search', 'category', 'period', 'perPage'])->all(),
            'property' => (string) ($this->chosenProperty($request, $properties) ?? ''),
        ];
    }

    /**
     * The agreements and month-by-month payments in `$entries`, what they
     * come to in this report, and what was received or paid.
     *
     * @param  Collection<int, array<string, mixed>>  $entries
     * @return array{agreements: int, count: int, amount: float, moved: float}
     */
    private function totalsOf(Collection $entries): array
    {
        return [
            'agreements' => $entries->pluck('agreement.key')->filter()->unique()->count(),
            'count' => $entries->sum('count'),
            'amount' => round($entries->sum('standard'), 2),
            'moved' => round($entries->sum('moved'), 2),
        ];
    }

    /**
     * Each type of bill, expense and other income within its category, the
     * largest first.
     *
     * @param  Collection<int, array<string, mixed>>  $entries
     * @return list<array{category: string, type: string, agreements: int, count: int, amount: float, moved: float}>
     */
    private function lines(Collection $entries): array
    {
        return $entries->whereNotNull('type')
            ->groupBy(fn (array $entry) => "{$entry['category']}.{$entry['type']}")
            ->map(fn (Collection $of) => ['category' => $of[0]['category'], 'type' => $of[0]['type'], ...$this->totalsOf($of)])
            ->sortBy([['amount', 'desc'], ['type', 'asc']])
            ->values()
            ->all();
    }

    /**
     * Standard income and expenditure in each month, by category and
     * altogether.
     *
     * @param  Collection<int, array<string, mixed>>  $entries
     * @param  list<string>  $months
     * @param  list<string>  $categories
     * @return list<array{month: string, categories: array<string, float>, in: float, out: float}>
     */
    private function byMonth(Collection $entries, array $months, array $categories): array
    {
        $byMonth = $entries->groupBy('month');

        return array_map(function (string $month) use ($byMonth, $categories) {
            $of = $byMonth->get($month, collect());
            $byCategory = $of->groupBy('category');

            return [
                'month' => $month,
                'categories' => collect($categories)->mapWithKeys(fn (string $category) => [$category => round($byCategory->get($category, collect())->sum('standard'), 2)])->all(),
                'in' => round($of->where('direction', 'in')->sum('standard'), 2),
                'out' => round($of->where('direction', 'out')->sum('standard'), 2),
            ];
        }, $months);
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $entries
     * @param  list<array{id: int, name: string, code: ?string}>  $properties
     * @return list<array<string, mixed>>
     */
    private function byProperty(Collection $entries, array $properties): array
    {
        $sums = fn (Collection $of) => ['in' => (float) $of->where('direction', 'in')->sum('standard'), 'out' => (float) $of->where('direction', 'out')->sum('standard')];

        return $this->propertyRows($properties, $entries->whereNotNull('propertyId')->groupBy('propertyId')->map($sums)->all(), ...array_values($sums($entries)));
    }

    /**
     * The agreements in `$entries` that match the search, by kind, the
     * largest first: what each comes to a month and in the period.
     *
     * @param  Collection<int, array<string, mixed>>  $entries
     * @param  list<array{id: int, name: string, code: ?string}>  $properties
     * @return Collection<int, array<string, mixed>>
     */
    private function agreementRows(Collection $entries, array $properties, string $search): Collection
    {
        $names = array_column($properties, 'name', 'id');

        return $entries->whereNotNull('agreement')
            ->groupBy('agreement.key')
            ->map(fn (Collection $of) => [
                ...collect($of[0]['agreement'])->except('parts')->all(),
                'properties' => $of->pluck('propertyId')->unique()->map(fn (int $id) => $names[$id] ?? null)->filter()->sort()->values()->all(),
                'monthCount' => $of->pluck('month')->unique()->count(),
                'amount' => round($of->sum('standard'), 2),
            ])
            ->filter(fn (array $row) => $this->matchesSearch($search, $row['party'], $row['number'], ...$row['properties']))
            ->sortBy([
                fn (array $a, array $b) => array_search($a['category'], self::SPREAD, true) <=> array_search($b['category'], self::SPREAD, true),
                ['amount', 'desc'],
                ['party', 'asc'],
                ['key', 'asc'],
            ])
            ->values();
    }
}
