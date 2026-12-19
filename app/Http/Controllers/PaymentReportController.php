<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\FiltersByPeriod;
use App\Http\Controllers\Concerns\ListsRecords;
use App\Http\Controllers\Concerns\PreparesReports;
use App\Http\Controllers\Concerns\ReadsCashFlow;
use App\Models\Company;
use App\Models\Property;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The payments report: every payment in and out that matches the filters
 * (dates, property, direction, kind, method, smallest and largest amount,
 * and search), with what they add up to altogether, by month and by
 * how they were paid. Every
 * figure follows every filter. It reads the
 * same ledger as the payments overview, so only money that moved counts.
 */
class PaymentReportController extends Controller
{
    use FiltersByPeriod, ListsRecords, PreparesReports, ReadsCashFlow;

    /**
     * Page sizes the report's list offers; the first is the default.
     */
    private const ROWS_PER_PAGE = [25, 50, 100];

    /**
     * The most payments one download holds.
     */
    private const DOWNLOAD_LIMIT = 20000;

    public function index(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Reports/Payments', ['company' => null]);
        }

        $categories = $this->categories($company);
        $properties = $company->properties()->orderBy('name')->get(['id', 'name', 'code']);
        $period = $this->periodFilter($request, 'this_month');
        $previous = $this->previousPeriod($period);
        $filters = $this->filters($request, $categories, $properties, $period);
        $payments = fn (?string $except = null) => $this->payments($company, $filters, $period, $except);

        $page = $this->sorted($payments(), $filters)->paginate($filters['perPage'])->withQueryString();

        return Inertia::render('Reports/Payments', [
            'company' => $this->reportCompany($company),
            'prepared' => $this->preparedBy($company, $request),
            'period' => $period,
            'previousPeriod' => $previous,
            'filters' => $filters,
            'properties' => $properties->map(fn (Property $property) => $property->only(['id', 'name', 'code']))->all(),
            'facets' => [
                'category' => $this->facetOptions($categories, $this->countBy($payments('category'), 'category')),
                'method' => $this->facetOptions(self::CASH_METHODS, $this->countBy($payments('method'), 'method')),
            ],
            'totals' => $this->totals($payments()),
            'previousTotals' => $previous ? $this->totals($this->payments($company, $filters, $previous)) : null,
            'months' => $this->byMonth($payments()),
            'methods' => $this->byMethod($payments()),
            'transactions' => $page->setCollection($this->rows($company, $page->getCollection(), $properties, $filters)),
            'downloadLimit' => self::DOWNLOAD_LIMIT,
        ]);
    }

    /**
     * Every payment the filters leave, for the browser to make into a PDF
     * or a spreadsheet in the user's language.
     */
    public function download(Request $request): JsonResponse
    {
        $company = Company::findOrFail($request->user()->company_id);
        $properties = $company->properties()->orderBy('name')->get(['id', 'name', 'code']);
        $period = $this->periodFilter($request, 'this_month');
        $filters = $this->filters($request, $this->categories($company), $properties, $period);

        // A report with payments missing from it would be wrong without saying so.
        abort_if($this->payments($company, $filters, $period)->count() > self::DOWNLOAD_LIMIT, 422, 'Too many payments for one download.');

        return response()->json([
            'payments' => $this->rows($company, $this->sorted($this->payments($company, $filters, $period), $filters)->get(), $properties, $filters),
        ]);
    }

    /**
     * @return list<string>
     */
    private function categories(Company $company): array
    {
        return $this->cashCategories(Gate::allows('salaries.view'), $company->countsExtraPaymentsAsRevenue());
    }

    /**
     * The ledger over `$period`, at the chosen property when there is one,
     * narrowed by the filters but the one named in `$except`.
     *
     * @param  array<string, mixed>  $filters
     * @param  array{from: ?string, to: ?string}  $period
     */
    private function payments(Company $company, array $filters, array $period, ?string $except = null): QueryBuilder
    {
        $ledger = $this->cashLedger($company, Gate::allows('salaries.view'), $filters['property'] === '' ? null : (int) $filters['property']);
        $search = $filters['search'];

        return $this->wherePeriod($ledger, 'date', $period)
            ->when($search !== '', fn (QueryBuilder $query) => $query->where(fn (QueryBuilder $query) => $query
                ->whereLike('party', "%{$search}%")
                ->orWhereLike('number', "%{$search}%")
                ->orWhereLike('detail', "%{$search}%")))
            ->when($filters['direction'] !== '', fn (QueryBuilder $query) => $query->where('direction', $filters['direction']))
            ->when($except !== 'category' && $filters['category'] !== [], fn (QueryBuilder $query) => $query->whereIn('category', $filters['category']))
            ->when($except !== 'method' && $filters['method'] !== [], fn (QueryBuilder $query) => $query->whereIn('method', $filters['method']))
            // Compared as the amounts are shown, to the fils; cast, or SQLite compares them as text.
            ->when($filters['min'] !== '', fn (QueryBuilder $query) => $query->whereRaw('round(amount, 2) >= cast(? as decimal(14, 2))', [$filters['min']]))
            ->when($filters['max'] !== '', fn (QueryBuilder $query) => $query->whereRaw('round(amount, 2) <= cast(? as decimal(14, 2))', [$filters['max']]));
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    private function sorted(QueryBuilder $payments, array $filters): QueryBuilder
    {
        return $payments
            ->orderBy($filters['sort'], $filters['order'])
            ->when($filters['sort'] !== 'date', fn (QueryBuilder $query) => $query->orderByDesc('date'))
            ->orderBy('category')
            ->orderByDesc('record_id');
    }

    /**
     * The chosen filters as the URL carries them; anything unknown or
     * unreadable is dropped, so a stale or hand-edited link still opens.
     *
     * @param  list<string>  $categories
     * @param  Collection<int, Property>  $properties
     * @param  array{value: string}  $period
     * @return array<string, mixed>
     */
    private function filters(Request $request, array $categories, Collection $properties, array $period): array
    {
        $oneOf = fn (string $key, array $allowed, string $default) => in_array($request->query($key), $allowed, true) ? $request->query($key) : $default;
        $amount = fn (string $key) => is_string($value = $request->query($key)) && preg_match('/^\d{1,12}(\.\d{1,2})?$/', $value) ? $value : '';
        $perPage = $request->integer('perPage');

        return [
            ...$this->listFilters($request, ['category' => $categories, 'method' => self::CASH_METHODS]),
            'period' => $period['value'],
            'property' => (string) ($properties->firstWhere('id', $request->integer('property'))?->id ?? ''),
            'direction' => $oneOf('direction', ['in', 'out'], ''),
            'min' => $amount('min'),
            'max' => $amount('max'),
            'sort' => $oneOf('sort', ['date', 'amount'], 'date'),
            'order' => $oneOf('order', ['asc', 'desc'], 'desc'),
            'perPage' => in_array($perPage, self::ROWS_PER_PAGE, true) ? $perPage : self::ROWS_PER_PAGE[0],
        ];
    }

    /**
     * Money in and out altogether, with the average and largest payment.
     *
     * @return array{in: array{count: int, amount: float}, out: array{count: int, amount: float}, count: int, average: float, largest: float}
     */
    private function totals(QueryBuilder $payments): array
    {
        $rows = $payments->groupBy('direction')->selectRaw('direction, count(*) as aggregate, sum(amount) as total, max(amount) as largest')->get()->keyBy('direction');
        $total = fn (string $direction) => ['count' => (int) ($rows[$direction]->aggregate ?? 0), 'amount' => round((float) ($rows[$direction]->total ?? 0), 2)];
        [$in, $out] = [$total('in'), $total('out')];
        $count = $in['count'] + $out['count'];

        return [
            'in' => $in,
            'out' => $out,
            'count' => $count,
            'average' => $count > 0 ? round(($in['amount'] + $out['amount']) / $count, 2) : 0.0,
            'largest' => round((float) $rows->max('largest'), 2),
        ];
    }

    /**
     * Money in and out by how it was paid, in the filter's order, with the
     * payments that have no method recorded last.
     *
     * @return list<array{method: ?string, count: int, in: float, out: float}>
     */
    private function byMethod(QueryBuilder $payments): array
    {
        $rows = $payments->groupBy('method', 'direction')->selectRaw('method, direction, count(*) as aggregate, sum(amount) as total')->get();

        return collect([...self::CASH_METHODS, null])
            ->map(fn (?string $method) => [$method, $rows->whereStrict('method', $method)])
            ->filter(fn (array $group) => $group[1]->isNotEmpty())
            ->map(fn (array $group) => [
                'method' => $group[0],
                'count' => (int) $group[1]->sum('aggregate'),
                'in' => round((float) $group[1]->where('direction', 'in')->sum('total'), 2),
                'out' => round((float) $group[1]->where('direction', 'out')->sum('total'), 2),
            ])
            ->values()
            ->all();
    }

    /**
     * Money in and out in each month that had any, oldest first.
     *
     * @return list<array{month: string, in: float, out: float}>
     */
    private function byMonth(QueryBuilder $payments): array
    {
        return collect($this->cashByDay($payments))
            ->groupBy(fn (array $day) => substr($day['date'], 0, 7))
            ->sortKeys()
            ->map(fn (Collection $days, string $month) => [
                'month' => $month,
                'in' => round((float) $days->where('direction', 'in')->sum('total'), 2),
                'out' => round((float) $days->where('direction', 'out')->sum('total'), 2),
            ])
            ->values()
            ->all();
    }

    /**
     * Payments as the report lists them, each with the property or
     * properties it was for.
     *
     * @param  Collection<int, object>  $payments
     * @param  Collection<int, Property>  $properties
     * @param  array<string, mixed>  $filters
     * @return Collection<int, array<string, mixed>>
     */
    private function rows(Company $company, Collection $payments, Collection $properties, array $filters): Collection
    {
        $names = $properties->pluck('name', 'id');
        $clientPayments = $payments->where('category', 'client_payment')->pluck('record_id');
        $chosen = $filters['property'] === '' ? null : (int) $filters['property'];
        $paidFor = $chosen !== null || $clientPayments->isEmpty()
            ? collect()
            : $this->clientPaymentParts($company)->whereIn('payment_id', $clientPayments)->get()->groupBy('payment_id');

        return $payments->map(function (object $row) use ($names, $paidFor, $chosen) {
            $propertyIds = match (true) {
                $chosen !== null => [$chosen],
                $row->category === 'client_payment' => $paidFor->get($row->record_id, collect())->pluck('property_id')->all(),
                default => [$row->property_id],
            };

            return [
                'key' => "{$row->category}-{$row->record_id}",
                'category' => $row->category,
                'direction' => $row->direction,
                'recordId' => (int) $row->record_id,
                'parentId' => $row->parent_id === null ? null : (int) $row->parent_id,
                'date' => substr((string) $row->date, 0, 10),
                'party' => $row->party,
                'number' => $row->number,
                'detail' => $row->detail,
                'method' => $row->method,
                'amount' => round((float) $row->amount, 2),
                'properties' => collect($propertyIds)->map(fn (int|string|null $id) => $names->get($id))->filter()->sort()->values()->all(),
            ];
        })->values();
    }
}
