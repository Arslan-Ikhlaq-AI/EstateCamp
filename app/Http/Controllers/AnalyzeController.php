<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\FiltersByPeriod;
use App\Http\Controllers\Concerns\PreparesReports;
use App\Http\Controllers\Concerns\ReadsPortfolioCharts;
use App\Http\Controllers\Concerns\ReadsPropertyMoney;
use App\Http\Controllers\Concerns\ReadsStandardMoney;
use App\Models\Company;
use App\Models\Property;
use App\Models\PropertyType;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

/**
 * How the portfolio earns: each property's revenue over a period, where it
 * came from, what the property spent and what was left, along a timeline
 * of days, weeks or months, against the same stretch of time before it.
 * Beside the money: how full the units are, the agreements in force, the
 * rent charged, repairs and staff (see ReadsPortfolioCharts).
 *
 * A period still running is counted up to today, and compared with as many
 * days of the period before it, so this year so far is set against the
 * same part of last year.
 */
class AnalyzeController extends Controller
{
    use FiltersByPeriod, PreparesReports, ReadsPortfolioCharts, ReadsPropertyMoney, ReadsStandardMoney;

    /**
     * How the timeline groups days, finest first.
     */
    public const BUCKETS = ['day', 'week', 'month'];

    /**
     * The fewest and most days a timeline may cover in each grouping, so a
     * chart has neither one bar nor hundreds.
     */
    private const BUCKET_DAYS = ['day' => [1, 92], 'week' => [14, 731], 'month' => [45, PHP_INT_MAX]];

    /**
     * What the standard charts call each of the statement's kinds of money,
     * by side, in the order a column stacks them.
     */
    private const STANDARD_KINDS = [
        'revenue' => [
            'client_payment' => 'contract_rent', 'rental_payment' => 'short_term', 'property_income' => 'property_income',
            'commission' => 'extra_payments', 'deposit' => 'extra_payments', 'extra_income' => 'extra_payments',
        ],
        'expense' => [
            'landlord_rent' => 'landlord', 'salary' => 'salaries', 'maintenance' => 'maintenance', 'bill' => 'bills',
            'other_payment' => 'others', 'maintenance_contract' => 'contracts', 'extra_paid_out' => 'extra_paid_out',
        ],
    ];

    /**
     * What a chart can be read again for on its own, when it is given other
     * dates than the page's: the money of the period (`money`), that and how
     * full the units are (`ranking`), the standard charts, or one of the
     * charts of ReadsPortfolioCharts.
     */
    public const SECTIONS = ['money', 'ranking', 'standard', ...self::PORTFOLIO_CHARTS];

    /**
     * Show the period chosen (`?period=`, this year by default; any month or
     * range of days), grouped by `?by=` (day, week or month; chosen from the
     * period's length by default), for one kind of property (`?type=`, a
     * property type's slug) or all of them. `?property=` is the one the
     * charts open on; every property's figures are sent either way.
     */
    public function __invoke(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Analyze/Index', ['company' => null]);
        }

        ['properties' => $properties, 'types' => $types, 'type' => $type, 'shown' => $shown] = $scope = $this->propertiesShown($request, $company);
        $period = $this->chosenPeriod($request);

        return Inertia::render('Analyze/Index', [
            'company' => ['currency' => $company->default_currency],
            'moneyKinds' => $this->moneyKinds($company),
            'type' => $type,
            'property' => $shown->firstWhere('id', $request->integer('property'))?->id,
            'propertyTypes' => $types->map(fn (PropertyType $propertyType) => [
                'value' => $propertyType->slug,
                'label' => $propertyType->name,
                'count' => $properties->filter(fn (Property $property) => $property->property_type_id === $propertyType->id)->count(),
            ])->all(),
            ...$this->money($company, $period, $request->query('by'), $scope),
            'standard' => $this->standard($company, $period, $shown->pluck('id')->flip(), $type === null),
            'charts' => $this->charts($company, $period, $request->query('by'), $scope),
        ]);
    }

    /**
     * What one chart shows for dates of its own (`?period=`), in the shape
     * the page has it in, for the same kind of property as the page.
     */
    public function chart(Request $request, string $section): JsonResponse
    {
        $company = Company::findOrFail($request->user()->company_id);
        $period = $this->chosenPeriod($request);
        $scope = $this->propertiesShown($request, $company);

        if ($section === 'standard') {
            return response()->json(['period' => $period, 'standard' => $this->standard($company, $period, $scope['shown']->pluck('id')->flip(), $scope['type'] === null)]);
        }

        if ($section === 'money') {
            return response()->json($this->money($company, $period, null, $scope));
        }

        if ($section === 'ranking') {
            return response()->json([...$this->money($company, $period, null, $scope), 'charts' => $this->charts($company, $period, null, $scope, ['occupancy'])]);
        }

        $charts = $this->charts($company, $period, null, $scope, [$section]);

        abort_if($charts[$section] === null, 403);

        return response()->json(['period' => $period, 'charts' => $charts]);
    }

    /**
     * The period asked for. There is no "all time" here, as a chart needs a
     * first day.
     *
     * @return array{value: string, name: string, kind: string, from: string, to: string, default: string}
     */
    private function chosenPeriod(Request $request): array
    {
        $period = $this->periodFilter($request, 'this_year');

        return $period['kind'] === 'all'
            ? [...$this->resolvePeriod('this_year'), 'value' => '', 'default' => 'this_year']
            : $period;
    }

    /**
     * The company's properties, the kinds there are, the kind asked for
     * (null for all) and the properties of that kind.
     *
     * @return array{properties: Collection<int, Property>, types: Collection<int, PropertyType>, type: ?string, shown: Collection<int, Property>}
     */
    private function propertiesShown(Request $request, Company $company): array
    {
        $properties = $company->properties()->with('propertyType:id,name,slug')->orderBy('name')->get(['id', 'name', 'code', 'city', 'area', 'property_type_id']);
        $types = $properties->pluck('propertyType')->filter()->unique('id')->sortBy('name')->values();
        $type = $types->firstWhere('slug', $request->query('type'))?->slug;

        return [
            'properties' => $properties,
            'types' => $types,
            'type' => $type,
            'shown' => $type === null ? $properties : $properties->filter(fn (Property $property) => $property->propertyType?->slug === $type)->values(),
        ];
    }

    /**
     * The last day of `$period` that counts: today while it is running.
     *
     * @param  array{from: string, to: string}  $period
     */
    private function lastDayOf(array $period): CarbonImmutable
    {
        $to = CarbonImmutable::parse($period['to']);
        $today = CarbonImmutable::today();

        return CarbonImmutable::parse($period['from'])->lte($today) && $today->lt($to) ? $today : $to;
    }

    /**
     * The groupings a period of `$days` can be shown in, and the one it is
     * shown in: `$asked` when it is one of them.
     *
     * @return array{buckets: list<string>, by: string}
     */
    private function grouping(int $days, mixed $asked): array
    {
        $buckets = array_values(array_filter(self::BUCKETS, fn (string $bucket) => $days >= self::BUCKET_DAYS[$bucket][0] && $days <= self::BUCKET_DAYS[$bucket][1]));

        return ['buckets' => $buckets, 'by' => in_array($asked, $buckets, true) ? $asked : $this->defaultBucket($days)];
    }

    /**
     * The charts besides money, over the steps the money is grouped in. The
     * last step is shown whole, so rent due later this month is in it.
     *
     * @param  array{from: string, to: string}  $period
     * @param  array{type: ?string, shown: Collection<int, Property>}  $scope
     * @param  list<string>  $only
     * @return array<string, mixed>
     */
    private function charts(Company $company, array $period, mixed $by, array $scope, array $only = self::PORTFOLIO_CHARTS): array
    {
        $from = CarbonImmutable::parse($period['from']);
        $through = $this->lastDayOf($period);
        $by = $this->grouping((int) $from->diffInDays($through) + 1, $by)['by'];
        $steps = $this->timeline($from, $this->endOfStep($through, $by)->min(CarbonImmutable::parse($period['to'])), $by);
        $stepOf = fn (string $date) => $this->bucketIndex($from, CarbonImmutable::parse($date), $by);

        return ['by' => $by, ...$this->portfolioCharts($company, $period, $steps, $stepOf, $scope['shown']->pluck('id')->flip(), $scope['type'] === null, $only)];
    }

    /**
     * The money of `$period` along its timeline, for every property shown
     * together and for each one, beside the period before it.
     *
     * @param  array{from: string, to: string}  $period
     * @param  array{type: ?string, shown: Collection<int, Property>}  $scope
     * @return array<string, mixed>
     */
    private function money(Company $company, array $period, mixed $by, array $scope): array
    {
        ['type' => $type, 'shown' => $shown] = $scope;
        $from = CarbonImmutable::parse($period['from']);
        $to = CarbonImmutable::parse($period['to']);
        $through = $this->lastDayOf($period);
        $days = (int) $from->diffInDays($through) + 1;
        $previous = $this->previousPeriod($period);

        if ($previous !== null && $through->lt($to)) {
            $previous['to'] = CarbonImmutable::parse($previous['from'])->addDays($days - 1)->min(CarbonImmutable::parse($previous['to']))->toDateString();
        }

        ['buckets' => $buckets, 'by' => $by] = $this->grouping($days, $by);
        $timeline = $this->timeline($from, $through, $by);
        $shownIds = $shown->pluck('id')->flip();

        // Money of no property listed here (a client payment no contract was found for) counts in the totals unless one kind of property is shown.
        $placed = fn (Collection $money) => $money
            ->map(fn (array $row) => [...$row, 'property' => isset($shownIds[$row['property']]) ? $row['property'] : null])
            ->when($type !== null, fn (Collection $money) => $money->whereNotNull('property'))
            ->groupBy(fn (array $row) => $row['property'] ?? 'unlinked');
        $money = $placed($this->propertyMoney($company, $from->toDateString(), $through->toDateString()));
        $before = $previous === null ? collect() : $placed($this->propertyMoney($company, $previous['from'], $previous['to']));
        $index = fn (string $start) => fn (string $date) => $this->bucketIndex(CarbonImmutable::parse($start), CarbonImmutable::parse($date), $by);
        $kinds = $this->moneyKinds($company);
        $figures = fn (Collection $money, Collection $before) => $this->figures($kinds, $money, $before, $previous !== null, count($timeline), $index($from->toDateString()), $index($previous['from'] ?? $from->toDateString()));
        $figuresOf = fn (int|string $key) => $figures($money->get($key, collect()), $before->get($key, collect()));

        return [
            'period' => $period,
            'through' => $through->toDateString(),
            'isToDate' => $through->lt($to),
            'previousPeriod' => $previous,
            'by' => $by,
            'buckets' => $buckets,
            'timeline' => $this->fillTimeline($timeline, $money->flatten(1), $previous === null ? null : $before->flatten(1), $index($from->toDateString()), $index($previous['from'] ?? $from->toDateString())),
            'totals' => $figures($money->flatten(1), $before->flatten(1)),
            'properties' => $shown
                ->map(fn (Property $property) => [
                    'id' => $property->id,
                    'name' => $property->name,
                    'code' => $property->code,
                    'type' => $property->propertyType?->name,
                    'typeSlug' => $property->propertyType?->slug,
                    'place' => $property->area ?? $property->city,
                    ...$figuresOf($property->id),
                ])
                ->sortBy([['revenue', 'desc'], ['name', 'asc']])
                ->values()
                ->all(),
            'unlinked' => $type === null ? $figuresOf('unlinked') : null,
        ];
    }

    /**
     * Standard revenue and outgoings by month, for every property and for
     * each one: agreements divided over the months they are for, whether
     * paid yet or not, and everything else in the month it was paid (see
     * ReadsStandardMoney). It covers the period's whole months, coming ones
     * too. Salaries are in only for those who may see them, at the property
     * a person is based.
     *
     * @param  array{from: string, to: string}  $period
     * @param  Collection<int, int>  $shownIds  The properties shown, as keys.
     * @param  bool  $withUnplaced  Whether money of none of them counts in the totals.
     * @return array{months: list<array{from: string, to: string}>, hasComingMonths: bool, kinds: array{revenue: list<string>, expense: list<string>}, totals: array<string, list<array<string, float>>>, properties: array<int, array<string, list<array<string, float>>>>}
     */
    private function standard(Company $company, array $period, Collection $shownIds, bool $withUnplaced): array
    {
        $withSalaries = Gate::allows('salaries.view');
        $months = $this->monthsOver($period['from'], $period['to']);
        $categories = $this->statementCategories($company, $withSalaries);
        $kindOf = array_merge(...array_values(self::STANDARD_KINDS));
        $kinds = array_map(fn (array $kinds) => array_values(array_unique(array_intersect_key($kinds, array_flip($categories)))), self::STANDARD_KINDS);
        $withUnplaced = $withUnplaced && User::signedInCampIds() === null;

        $money = $this->standardMoney($company, $withSalaries, null, $months)
            ->where('standard', '>', 0)
            ->filter(fn (array $entry) => $withUnplaced || isset($shownIds[$entry['propertyId']]));

        $byMonth = function (Collection $money) use ($months, $kinds, $kindOf): array {
            $sums = array_map(fn (array $kinds) => array_fill_keys($months, array_fill_keys($kinds, 0.0)), $kinds);

            foreach ($money as $entry) {
                $sums[$entry['direction'] === 'in' ? 'revenue' : 'expense'][$entry['month']][$kindOf[$entry['category']]] += $entry['standard'];
            }

            return array_map(fn (array $months) => array_map(fn (array $kinds) => array_map(fn (float $amount) => round($amount, 2), $kinds), array_values($months)), $sums);
        };

        return [
            'months' => array_map(fn (string $month) => ['from' => "{$month}-01", 'to' => CarbonImmutable::parse("{$month}-01")->endOfMonth()->toDateString()], $months),
            'hasComingMonths' => end($months) > today()->format('Y-m'),
            'kinds' => $kinds,
            'totals' => $byMonth($money),
            'properties' => $money->filter(fn (array $entry) => isset($shownIds[$entry['propertyId']]))->groupBy('propertyId')->map($byMonth)->all(),
        ];
    }

    /**
     * The grouping a period of `$days` opens in: days for a month or less,
     * weeks up to half a year, then months.
     */
    private function defaultBucket(int $days): string
    {
        return match (true) {
            $days <= 31 => 'day',
            $days <= 183 => 'week',
            default => 'month',
        };
    }

    /**
     * The days, weeks or months from `$from` to `$through`, each with its
     * first and last day within them.
     *
     * @return list<array{from: string, to: string}>
     */
    private function timeline(CarbonImmutable $from, CarbonImmutable $through, string $by): array
    {
        $buckets = [];
        $start = $from;

        while ($start->lte($through)) {
            $end = $this->endOfStep($start, $by)->min($through);

            $buckets[] = ['from' => $start->toDateString(), 'to' => $end->toDateString()];
            $start = $end->addDay();
        }

        return $buckets;
    }

    /**
     * The last day of the day, week or month `$date` is in.
     */
    private function endOfStep(CarbonImmutable $date, string $by): CarbonImmutable
    {
        return match ($by) {
            'day' => $date,
            'week' => $date->endOfWeek()->startOfDay(),
            default => $date->endOfMonth()->startOfDay(),
        };
    }

    /**
     * Where `$date` falls on a timeline starting on `$start`.
     */
    private function bucketIndex(CarbonImmutable $start, CarbonImmutable $date, string $by): int
    {
        return match ($by) {
            'day' => (int) $start->diffInDays($date),
            'week' => intdiv((int) $start->startOfWeek()->diffInDays($date), 7),
            default => ($date->year - $start->year) * 12 + $date->month - $start->month,
        };
    }

    /**
     * Revenue and expenses on each step of the timeline, and the revenue of
     * the same step of the period before (null without one).
     *
     * @param  list<array{from: string, to: string}>  $timeline
     * @param  Collection<int, array{side: string, date: string, amount: float}>  $money
     * @param  Collection<int, array{side: string, date: string, amount: float}>|null  $before
     * @return list<array{from: string, to: string, revenue: float, expenses: float, previous: ?float}>
     */
    private function fillTimeline(array $timeline, Collection $money, ?Collection $before, callable $index, callable $previousIndex): array
    {
        $timeline = array_map(fn (array $bucket) => [...$bucket, 'revenue' => 0.0, 'expenses' => 0.0, 'previous' => $before === null ? null : 0.0], $timeline);

        foreach ($money as $row) {
            $position = $index($row['date']);

            if (isset($timeline[$position])) {
                $timeline[$position][$row['side'] === 'revenue' ? 'revenue' : 'expenses'] += $row['amount'];
            }
        }

        foreach ($before?->where('side', 'revenue') ?? [] as $row) {
            $position = $previousIndex($row['date']);

            if (isset($timeline[$position])) {
                $timeline[$position]['previous'] += $row['amount'];
            }
        }

        return array_map(fn (array $bucket) => [
            ...$bucket,
            'revenue' => round($bucket['revenue'], 2),
            'expenses' => round($bucket['expenses'], 2),
            'previous' => $bucket['previous'] === null ? null : round($bucket['previous'], 2),
        ], $timeline);
    }

    /**
     * Revenue by where it came from, expenses by kind, what was left, the
     * same for the period before (null without one), and the revenue and
     * expenses on each of the `$steps` steps of the timeline, the revenue
     * also by where it came from and in the same step of the period before
     * (null without one).
     *
     * @param  array{revenue: list<string>, expense: list<string>}  $kinds
     * @param  Collection<int, array{side: string, kind: string, date: string, amount: float}>  $money
     * @param  Collection<int, array{side: string, kind: string, date: string, amount: float}>  $before
     * @return array{revenue: float, sources: array<string, float>, expenses: float, spending: array<string, float>, net: float, previous: ?array{revenue: float, expenses: float, net: float}, timeline: list<float>, expenseTimeline: list<float>, sourceTimeline: list<array<string, float>>, previousTimeline: ?list<float>}
     */
    private function figures(array $kinds, Collection $money, Collection $before, bool $hasPrevious, int $steps, callable $index, callable $previousIndex): array
    {
        $byKind = fn (Collection $rows, string $side) => collect($kinds[$side])
            ->mapWithKeys(fn (string $kind) => [$kind => round((float) $rows->where('kind', $kind)->sum('amount'), 2)])
            ->all();
        $total = fn (Collection $rows, string $side) => round((float) $rows->where('side', $side)->sum('amount'), 2);
        $sourceTimeline = array_fill(0, $steps, array_fill_keys($kinds['revenue'], 0.0));
        $expenseTimeline = array_fill(0, $steps, 0.0);
        $previousTimeline = array_fill(0, $steps, 0.0);

        foreach ($money as $row) {
            $position = $index($row['date']);

            if (! isset($sourceTimeline[$position])) {
                continue;
            }

            if ($row['side'] === 'revenue') {
                $sourceTimeline[$position][$row['kind']] += $row['amount'];
            } else {
                $expenseTimeline[$position] += $row['amount'];
            }
        }

        foreach ($before->where('side', 'revenue') as $row) {
            $position = $previousIndex($row['date']);

            if (isset($previousTimeline[$position])) {
                $previousTimeline[$position] += $row['amount'];
            }
        }

        return [
            'revenue' => $total($money, 'revenue'),
            'sources' => $byKind($money, 'revenue'),
            'expenses' => $total($money, 'expense'),
            'spending' => $byKind($money, 'expense'),
            'net' => round($total($money, 'revenue') - $total($money, 'expense'), 2),
            'previous' => $hasPrevious ? [
                'revenue' => $total($before, 'revenue'),
                'expenses' => $total($before, 'expense'),
                'net' => round($total($before, 'revenue') - $total($before, 'expense'), 2),
            ] : null,
            'timeline' => array_map(fn (array $sources) => round(array_sum($sources), 2), $sourceTimeline),
            'expenseTimeline' => array_map(fn (float $amount) => round($amount, 2), $expenseTimeline),
            'sourceTimeline' => array_map(fn (array $sources) => array_map(fn (float $amount) => round($amount, 2), $sources), $sourceTimeline),
            'previousTimeline' => $hasPrevious ? array_map(fn (float $amount) => round($amount, 2), $previousTimeline) : null,
        ];
    }
}
