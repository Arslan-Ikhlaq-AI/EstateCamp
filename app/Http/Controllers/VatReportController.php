<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\FiltersReports;
use App\Http\Controllers\Concerns\ReadsIncomeStatement;
use App\Http\Controllers\Concerns\ReadsVat;
use App\Models\Company;
use App\Models\VatEntry;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

/**
 * VAT and expenses, for filing the tax: the VAT collected, the VAT paid to
 * landlords and what the company spent, in a period, by month and by year.
 * VAT counts on the day it was received or paid, and expenses are every
 * payment that went out, on the day it was paid.
 */
class VatReportController extends Controller
{
    use FiltersReports, ReadsIncomeStatement, ReadsVat;

    private const DEFAULT_PERIOD = 'this_year';

    public function index(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Reports/Vat', ['company' => null]);
        }

        $properties = $this->propertyOptions($company);
        $period = $this->datedPeriod($request);
        $filters = $this->filters($request, $properties, $period);
        $propertyId = $filters['property'] === '' ? null : (int) $filters['property'];

        $vat = $this->settledVat($company, $propertyId);
        $expenses = $this->expenses($company, $propertyId);
        $inPeriod = $this->wherePeriod(clone $vat, 'settled_on', $period);
        $byKind = $this->expensesByKind($this->wherePeriod(clone $expenses, 'date', $period));
        $toCome = $this->vatFigures($this->wherePeriod($this->vatQuery($company, $propertyId)->whereNull('settled_on'), 'counts_on', $period));

        return Inertia::render('Reports/Vat', [
            'company' => $this->reportCompany($company),
            'prepared' => $this->preparedBy($company, $request),
            'period' => $period,
            'filters' => $filters,
            'propertyOptions' => $properties,
            'figures' => [
                ...$this->vatFigures($inPeriod),
                'inToCome' => $toCome['inToCome'],
                'outToCome' => $toCome['outToCome'],
                'expenses' => round(array_sum(array_column($byKind, 'amount')), 2),
            ],
            'hasSalaries' => Gate::allows('salaries.view'),
            'months' => $this->byTime($this->wherePeriod(clone $vat, 'settled_on', $period), $this->wherePeriod(clone $expenses, 'date', $period), 7, $this->monthsOf($period)),
            'years' => $this->byTime($vat, $expenses, 4),
            'expenses' => $byKind,
            'vatByKind' => $this->vatByKind($inPeriod),
            'entries' => $this->entries($inPeriod, $filters['search'])
                ->paginate($filters['perPage'])
                ->withQueryString()
                ->through(fn (VatEntry $entry) => self::vatDetails($entry)),
            'downloadLimit' => self::REPORT_DOWNLOAD_LIMIT,
        ]);
    }

    /**
     * Every VAT record the filters leave, for the browser to make into a PDF
     * or a spreadsheet in the user's language.
     */
    public function download(Request $request): JsonResponse
    {
        $company = Company::findOrFail($request->user()->company_id);
        $properties = $this->propertyOptions($company);
        $period = $this->datedPeriod($request);
        $filters = $this->filters($request, $properties, $period);
        $entries = $this->entries($this->wherePeriod($this->settledVat($company, $filters['property'] === '' ? null : (int) $filters['property']), 'settled_on', $period), $filters['search']);

        abort_if((clone $entries)->count() > self::REPORT_DOWNLOAD_LIMIT, 422, 'Too many VAT records for one download.');

        return response()->json(['entries' => $entries->get()->map(fn (VatEntry $entry) => self::vatDetails($entry))]);
    }

    /**
     * The chosen period. A tax report always has a first and last day, so
     * all time falls back to this year; the years are listed on their own.
     *
     * @return array{value: string, name: string, kind: string, from: string, to: string, default: string}
     */
    private function datedPeriod(Request $request): array
    {
        $period = $this->periodFilter($request, self::DEFAULT_PERIOD);

        return $period['from'] === null ? [...$this->resolvePeriod(self::DEFAULT_PERIOD), 'value' => '', 'default' => self::DEFAULT_PERIOD] : $period;
    }

    /**
     * @param  list<array{id: int, name: string, code: ?string}>  $properties
     * @param  array{value: string}  $period
     * @return array<string, mixed>
     */
    private function filters(Request $request, array $properties, array $period): array
    {
        return [
            ...collect($this->reportFilters($request, [], ['amount'], $period))->only(['search', 'period', 'perPage'])->all(),
            'property' => (string) ($this->chosenProperty($request, $properties) ?? ''),
        ];
    }

    /**
     * VAT already received or paid.
     *
     * @return Builder<VatEntry>
     */
    private function settledVat(Company $company, ?int $propertyId): Builder
    {
        return $this->vatQuery($company, $propertyId)->whereNotNull('settled_on');
    }

    /**
     * Every payment out of the ledger; salaries only for those who may see them.
     */
    private function expenses(Company $company, ?int $propertyId): QueryBuilder
    {
        return $this->statementLedger($company, Gate::allows('salaries.view'), $propertyId)->where('direction', 'out');
    }

    /**
     * @param  Builder<VatEntry>  $vat
     * @return Builder<VatEntry>
     */
    private function entries(Builder $vat, string $search): Builder
    {
        return $this->searchVat(clone $vat, $search)->with(self::vatRelations())->orderByDesc('settled_on')->orderByDesc('id');
    }

    /**
     * What was spent on each kind of expense, the largest first.
     *
     * @return list<array{category: string, count: int, amount: float}>
     */
    private function expensesByKind(QueryBuilder $expenses): array
    {
        return $expenses->groupBy('category')
            ->selectRaw('category, count(*) as aggregate, sum(amount) as total')
            ->get()
            ->map(fn (object $row) => ['category' => $row->category, 'count' => (int) $row->aggregate, 'amount' => round((float) $row->total, 2)])
            ->sortBy([['amount', 'desc'], ['category', 'asc']])
            ->values()
            ->all();
    }

    /**
     * The VAT from each kind of record, in their usual order.
     *
     * @param  Builder<VatEntry>  $vat
     * @return list<array{kind: string, direction: string, count: int, base: float, amount: float}>
     */
    private function vatByKind(Builder $vat): array
    {
        $order = array_keys(VatEntry::KINDS);

        return (clone $vat)->toBase()
            ->groupBy('source_type', 'direction')
            ->selectRaw('source_type, direction, count(*) as aggregate, sum(base_amount) as base, sum(amount) as total')
            ->get()
            ->map(fn (object $row) => [
                'kind' => $row->source_type,
                'direction' => $row->direction,
                'count' => (int) $row->aggregate,
                'base' => round((float) $row->base, 2),
                'amount' => round((float) $row->total, 2),
            ])
            ->sortBy(fn (array $row) => array_search($row['kind'], $order, true))
            ->values()
            ->all();
    }

    /**
     * VAT and expenses added up by the first `$length` characters of their
     * date: 7 for months, 4 for years. Without `$times` only those with
     * money in them are listed, the latest first.
     *
     * @param  Builder<VatEntry>  $vat
     * @param  list<string>|null  $times
     * @return list<array{time: string, in: float, out: float, net: float, expenses: float}>
     */
    private function byTime(Builder $vat, QueryBuilder $expenses, int $length, ?array $times = null): array
    {
        $sums = [];

        (clone $vat)->toBase()
            ->groupBy('settled_on', 'direction')
            ->selectRaw('settled_on as date, direction, sum(amount) as total')
            ->get()
            ->each(function (object $row) use (&$sums, $length): void {
                $time = substr((string) $row->date, 0, $length);
                $sums[$time][$row->direction] = ($sums[$time][$row->direction] ?? 0) + (float) $row->total;
            });

        DB::query()->fromSub($expenses, 'spent')
            ->groupBy('date')
            ->selectRaw('date, sum(amount) as total')
            ->get()
            ->each(function (object $row) use (&$sums, $length): void {
                $time = substr((string) $row->date, 0, $length);
                $sums[$time]['expenses'] = ($sums[$time]['expenses'] ?? 0) + (float) $row->total;
            });

        if ($times === null) {
            $times = array_map(strval(...), array_keys($sums));
            rsort($times);
        }

        return array_map(function (string $time) use ($sums) {
            $of = $sums[$time] ?? [];
            $in = round($of['in'] ?? 0, 2);
            $out = round($of['out'] ?? 0, 2);

            return ['time' => $time, 'in' => $in, 'out' => $out, 'net' => round($in - $out, 2), 'expenses' => round($of['expenses'] ?? 0, 2)];
        }, $times);
    }

    /**
     * The months (`Y-m`) the period touches.
     *
     * @param  array{from: string, to: string}  $period
     * @return list<string>
     */
    private function monthsOf(array $period): array
    {
        $months = ((int) substr($period['to'], 0, 4) - (int) substr($period['from'], 0, 4)) * 12 + (int) substr($period['to'], 5, 2) - (int) substr($period['from'], 5, 2) + 1;

        return $this->monthsEndingWith($period['to'], $months);
    }
}
