<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\FiltersReports;
use App\Http\Controllers\Concerns\ReadsIncomeStatement;
use App\Models\Company;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The income and expenditure report, on a cash basis: what was received and
 * paid over a period by kind, down to each type of bill and expense, against
 * the period before it, with each property and month, how it was paid, who
 * paid the most and who was paid the most. Every figure follows every filter
 * (dates, property, kind and method), but what was invoiced, which is shown
 * only for the whole company. The standard report has the same statement with
 * the agreements' money divided over the months it is for.
 */
class IncomeReportController extends Controller
{
    use FiltersReports, ReadsIncomeStatement;

    /**
     * How many payers and payees the report names.
     */
    private const TOP_PARTIES = 8;

    public function __invoke(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Reports/Income', ['company' => null]);
        }

        $withSalaries = Gate::allows('salaries.view');
        $categories = $this->statementCategories($company, $withSalaries);
        $properties = $this->propertyOptions($company);
        $propertyId = $this->chosenProperty($request, $properties);
        $period = $this->periodFilter($request, 'this_month');
        $previous = $this->previousPeriod($period);
        $chosen = $this->listFilters($request, ['category' => $categories, 'method' => self::CASH_METHODS]);
        $shown = $chosen['category'] === [] ? $categories : array_values(array_intersect($categories, $chosen['category']));

        $ledger = fn (?string $except = null) => $this->statementLedger($company, $withSalaries, $propertyId)
            ->when($except !== 'category' && $chosen['category'] !== [], fn (QueryBuilder $query) => $query->whereIn('category', $chosen['category']))
            ->when($except !== 'method' && $chosen['method'] !== [], fn (QueryBuilder $query) => $query->whereIn('method', $chosen['method']));
        $inPeriod = fn (?string $except = null) => $this->wherePeriod($ledger($except), 'date', $period);

        $lines = $this->statementLines($inPeriod());
        $previousLines = $previous ? $this->statementLines($this->wherePeriod($ledger(), 'date', $previous)) : null;
        $totals = $inPeriod()->groupBy('direction')->selectRaw('direction, sum(amount) as total')->pluck('total', 'direction');

        return Inertia::render('Reports/Income', [
            'company' => $this->reportCompany($company),
            'prepared' => $this->preparedBy($company, $request),
            'period' => $period,
            'previousPeriod' => $previous,
            'canSeeSalaries' => $withSalaries,
            'filters' => [
                'search' => '',
                'category' => $chosen['category'],
                'method' => $chosen['method'],
                'period' => $period['value'],
                'property' => (string) ($propertyId ?? ''),
            ],
            'propertyOptions' => $properties,
            'facets' => [
                'category' => $this->facetOptions($categories, $this->countBy($inPeriod('category'), 'category')),
                'method' => $this->facetOptions(self::CASH_METHODS, $this->countBy($inPeriod('method'), 'method')),
            ],
            'statement' => $this->byCategory($lines, $shown),
            'previousStatement' => $previousLines ? $this->byCategory($previousLines, $shown) : null,
            'types' => $this->byType($lines, $previousLines ?? collect()),
            'months' => $this->cashByMonth($ledger(), $this->statementMonths($period), $shown),
            'methods' => $this->cashByMethod($inPeriod()),
            'payers' => $this->cashByParty($inPeriod(), 'in', self::TOP_PARTIES),
            'payees' => $this->cashByParty($inPeriod(), 'out', self::TOP_PARTIES),
            'properties' => $propertyId === null
                ? $this->propertyRows($properties, $this->ledgerByProperty($company, $inPeriod()), (float) ($totals['in'] ?? 0), (float) ($totals['out'] ?? 0))
                : [],
            'invoiced' => $propertyId === null && $chosen['category'] === [] && $chosen['method'] === [] ? $this->invoiced($company, $period) : null,
        ]);
    }

    /**
     * The statement by category, every one shown present (zero when nothing
     * moved).
     *
     * @param  Collection<int, array<string, mixed>>  $lines
     * @param  list<string>  $categories
     * @return array<string, array{count: int, amount: float}>
     */
    private function byCategory(Collection $lines, array $categories): array
    {
        return collect($categories)
            ->mapWithKeys(fn (string $category) => [$category => [
                'count' => $lines->where('category', $category)->sum('count'),
                'amount' => round($lines->where('category', $category)->sum('amount'), 2),
            ]])
            ->all();
    }

    /**
     * Each type of bill, expense and other income within its category, the
     * largest first, with what it came to in the period before.
     *
     * @param  Collection<int, array<string, mixed>>  $lines
     * @param  Collection<int, array<string, mixed>>  $previousLines
     * @return list<array{category: string, type: string, count: int, amount: float, before: float}>
     */
    private function byType(Collection $lines, Collection $previousLines): array
    {
        $key = fn (array $line) => "{$line['category']}.{$line['type']}";
        $before = $previousLines->whereNotNull('type')->keyBy($key);
        $now = $lines->whereNotNull('type')->keyBy($key);

        return $before->map(fn (array $line) => [...$line, 'count' => 0, 'amount' => 0.0])
            ->merge($now)
            ->map(fn (array $line, string $key) => [...$line, 'before' => $before[$key]['amount'] ?? 0.0])
            ->sortBy([['amount', 'desc'], ['before', 'desc'], ['type', 'asc']])
            ->values()
            ->all();
    }

    /**
     * What was billed to clients in the period, whether paid yet or not.
     *
     * @param  array{from: ?string, to: ?string}  $period
     * @return array{count: int, subtotal: float, vat: float, total: float}
     */
    private function invoiced(Company $company, array $period): array
    {
        $invoices = fn () => $this->wherePeriod($company->invoices()->ofContracts()->whereNot('status', 'void'), 'issue_date', $period);

        return [
            'count' => $invoices()->count(),
            'subtotal' => round((float) $invoices()->sum('subtotal'), 2),
            'vat' => round((float) $invoices()->sum('vat_amount'), 2),
            'total' => round((float) $invoices()->sum('total'), 2),
        ];
    }
}
