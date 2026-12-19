<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\AgesReceivables;
use App\Http\Controllers\Concerns\FiltersReports;
use App\Http\Controllers\Concerns\ReadsAgreements;
use App\Http\Controllers\Concerns\ReadsCashFlow;
use App\Http\Controllers\Concerns\ReadsUnitOccupancy;
use App\Models\Company;
use App\Models\SalaryPayment;
use App\Models\StaffMember;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The overall summary: everything that happened in a period, for the whole
 * company or one property. What was received and paid out and the profit
 * that leaves, against the period before; the contracts in force, begun and
 * finished; how full the rooms, shops and apartments were; maintenance; and
 * each property and month side by side. What is owed, the cheques and the
 * staff belong to the company as a whole, so they show for all properties
 * only.
 *
 * Received is money that came in and profit is what is left of it after
 * what was paid out, from the same ledger as the payments reports.
 */
class SummaryReportController extends Controller
{
    use AgesReceivables, FiltersReports, ReadsAgreements, ReadsCashFlow, ReadsUnitOccupancy;

    public function __invoke(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Reports/Summary', ['company' => null]);
        }

        $withStaff = Gate::allows('salaries.view');
        $categories = $this->cashCategories($withStaff, $company->countsExtraPaymentsAsRevenue());
        $properties = $this->propertyOptions($company);
        $propertyId = $this->chosenProperty($request, $properties);
        $period = $this->periodFilter($request, 'this_month');
        $previous = $this->previousPeriod($period);
        $cash = fn (array $range) => $this->cashTotals($this->wherePeriod($this->cashLedger($company, $withStaff, $propertyId), 'date', $range), $categories);
        $days = $this->occupancyDays($period);
        $units = $this->unitsOver($company, $days, $propertyId);
        $agreements = $this->agreementsOf($company, $period, $propertyId)->where('state', '!=', 'draft');
        $isWholeCompany = $propertyId === null;

        return Inertia::render('Reports/Summary', [
            'company' => $this->reportCompany($company),
            'prepared' => $this->preparedBy($company, $request),
            'period' => $period,
            'previousPeriod' => $previous,
            'filters' => ['period' => $period['value'], 'property' => (string) ($propertyId ?? '')],
            'propertyOptions' => $properties,
            'canSeeStaff' => $withStaff,
            'cash' => $cash($period),
            'previousCash' => $previous ? $cash($previous) : null,
            'months' => $this->moneyByMonth($this->wherePeriod($this->cashLedger($company, $withStaff, $propertyId), 'date', $period)),
            'contracts' => $this->contracts($agreements, $period),
            'occupancy' => [
                'on' => $days['on']->toDateString(),
                ...$this->occupancyTotals($units),
                'kinds' => collect(self::OCCUPANCY_KINDS)
                    ->map(fn (string $kind) => ['kind' => $kind, ...$this->occupancyTotals($units->where('kind', $kind))])
                    ->filter(fn (array $kind) => $kind['total'] > 0)
                    ->values()
                    ->all(),
            ],
            'billing' => $isWholeCompany ? [
                'invoiced' => $this->totals($this->wherePeriod($company->invoices()->ofContracts()->whereNot('status', 'void'), 'issue_date', $period), 'total'),
                'receivables' => $this->receivableTotals($company),
            ] : null,
            'cheques' => $isWholeCompany ? [
                'cleared' => $this->totals($this->wherePeriod($company->cheques()->where('direction', 'received')->where('status', 'cleared'), 'cleared_on', $period)),
                'paid' => $this->totals($this->wherePeriod($company->cheques()->where('direction', 'issued')->where('status', 'cleared'), 'cleared_on', $period)),
                'bounced' => $this->totals($this->wherePeriod($company->cheques()->where('status', 'bounced'), 'bounced_on', $period)),
                'held' => $this->totals($company->cheques()->where('direction', 'received')->open()),
                'dueToPay' => $this->totals($company->cheques()->where('direction', 'issued')->whereIn('status', ['pending', 'issued'])->whereDate('cheque_date', '<=', today()->addDays(30))),
            ] : null,
            'maintenance' => $this->maintenance($company, $period, $propertyId),
            'staff' => $withStaff && $isWholeCompany ? $this->staff($company, $period) : null,
            'properties' => $isWholeCompany ? $this->properties($company, $withStaff, $period, $units, $properties) : [],
        ]);
    }

    /**
     * How many records `$query` holds and what `$column` comes to.
     *
     * @param  Builder<*>|HasMany<*, *>  $query
     * @return array{count: int, amount: float}
     */
    private function totals(Builder|HasMany $query, string $column = 'amount'): array
    {
        return ['count' => (clone $query)->count(), 'amount' => round((float) (clone $query)->sum($column), 2)];
    }

    /**
     * Each kind of agreement over the period: how many were in force, began
     * and finished, what those in force came to a month, what was paid on
     * them in it, and what is left to pay on them.
     *
     * @param  Collection<int, array<string, mixed>>  $agreements
     * @param  array{from: ?string, to: ?string}  $period
     * @return list<array<string, mixed>>
     */
    private function contracts(Collection $agreements, array $period): array
    {
        return collect(self::AGREEMENT_KINDS)
            ->map(function (string $direction, string $kind) use ($agreements, $period) {
                $ofKind = $agreements->where('kind', $kind);
                $inForce = $this->agreementsIn($ofKind, $period);

                return [
                    'kind' => $kind,
                    'direction' => $direction,
                    'count' => $inForce->count(),
                    'started' => $this->agreementsIn($ofKind, $period, 'started')->count(),
                    // One due to finish later in the period has not finished yet.
                    'ended' => $this->agreementsIn($ofKind, $period, 'ended')->filter(fn (array $agreement) => $agreement['endsOn'] < today()->toDateString())->count(),
                    'monthly' => round($inForce->sum('monthly'), 2),
                    'moved' => round($ofKind->sum('movedInPeriod'), 2),
                    'left' => round($inForce->sum('left'), 2),
                ];
            })
            ->values()
            ->all();
    }

    /**
     * Money in and out in each month that had any, oldest first.
     *
     * @return list<array{month: string, in: float, out: float}>
     */
    private function moneyByMonth(QueryBuilder $ledger): array
    {
        return collect($this->cashByDay($ledger))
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
     * Problems reported and fixed in the period, and the work open today.
     *
     * @param  array{from: ?string, to: ?string}  $period
     * @return array<string, mixed>
     */
    private function maintenance(Company $company, array $period, ?int $propertyId): array
    {
        $jobs = fn () => $company->maintenanceJobs()->when($propertyId !== null, fn (Builder $query) => $query->where('property_id', $propertyId));

        return [
            'reported' => $this->wherePeriod($jobs(), 'reported_on', $period)->count(),
            'completed' => $this->wherePeriod($jobs()->inStage('completed'), 'completed_on', $period)->count(),
            'open' => $jobs()->inStage(['open', 'in_progress'])->count(),
            'urgent' => $jobs()->inStage(['open', 'in_progress'])->whereIn('priority', ['high', 'urgent'])->count(),
            'unpaid' => $this->totals($jobs()->inStage('completed')->whereNull('paid_on')->where('amount', '>', 0)),
        ];
    }

    /**
     * Staff today, who joined and left in the period, the salaries for the
     * period's months and attendance marked in it.
     *
     * @param  array{from: ?string, to: ?string}  $period
     * @return array<string, mixed>
     */
    private function staff(Company $company, array $period): array
    {
        $current = $company->staffMembers()->current()->get();
        $salaries = $this->wherePeriod($company->salaryPayments(), 'period', [
            'from' => $period['from'] === null ? null : substr($period['from'], 0, 7).'-01',
            'to' => $period['to'],
        ])->get(['status', 'net_pay', 'amount_paid']);
        $unpaid = $salaries->where('status', '!=', 'paid');

        return [
            'headcount' => $current->count(),
            'onLeave' => $current->where('status', 'on_leave')->count(),
            'joined' => $this->wherePeriod($company->staffMembers(), 'joined_on', $period)->count(),
            'left' => $this->wherePeriod($company->staffMembers()->whereNotNull('left_on'), 'left_on', $period)->count(),
            'monthlyPayroll' => round($current->sum(fn (StaffMember $member) => $member->grossSalary()), 2),
            'net' => round((float) $salaries->sum('net_pay'), 2),
            'pending' => ['count' => $unpaid->count(), 'amount' => round($unpaid->sum(fn (SalaryPayment $salary) => $salary->remaining()), 2)],
            'attendanceRate' => $this->attendanceRate($company, $period),
        ];
    }

    /**
     * The share of working days worked in the period, a half day counting
     * as half; leave and days off are left out. Null when no working day
     * was marked.
     *
     * @param  array{from: ?string, to: ?string}  $period
     */
    private function attendanceRate(Company $company, array $period): ?float
    {
        $marked = $this->wherePeriod($company->staffAttendances(), 'work_date', $period)
            ->toBase()
            ->whereIn('status', ['present', 'half_day', 'absent'])
            ->groupBy('status')
            ->selectRaw('status, count(*) as aggregate')
            ->pluck('aggregate', 'status');
        $workingDays = $marked->sum();

        return $workingDays > 0 ? round(($marked->get('present', 0) + $marked->get('half_day', 0) / 2) / $workingDays * 100, 1) : null;
    }

    /**
     * Each property side by side: what it took in, paid out and how full it
     * was. What belongs to no property, such as head office salaries, has a
     * row of its own (`id` null), so the rows add up to the company.
     *
     * @param  array{from: ?string, to: ?string}  $period
     * @param  Collection<int, array<string, mixed>>  $units
     * @param  list<array{id: int, name: string, code: ?string}>  $properties
     * @return list<array<string, mixed>>
     */
    private function properties(Company $company, bool $withStaff, array $period, Collection $units, array $properties): array
    {
        $ledger = fn () => $this->wherePeriod($this->cashLedger($company, $withStaff), 'date', $period);
        $totals = $ledger()->groupBy('direction')->selectRaw('direction, sum(amount) as total')->pluck('total', 'direction');
        $money = $ledger()
            ->whereNot('category', 'client_payment')
            ->whereNotNull('property_id')
            ->groupBy('property_id', 'direction')
            ->selectRaw('property_id, direction, sum(amount) as total')
            ->get()
            ->groupBy('property_id');
        // A client payment can be for several properties, so each gets its part.
        $clientPayments = DB::query()
            ->fromSub($this->clientPaymentParts($company), 'parts')
            ->whereIn('payment_id', $ledger()->where('category', 'client_payment')->select('record_id'))
            ->groupBy('property_id')
            ->selectRaw('property_id, sum(amount) as total')
            ->pluck('total', 'property_id');
        $unitsByProperty = $units->groupBy('propertyId');

        $rows = array_map(function (array $property) use ($money, $clientPayments, $unitsByProperty) {
            $moved = $money->get($property['id'], collect())->pluck('total', 'direction');

            return [
                ...$property,
                'in' => round((float) ($moved['in'] ?? 0) + (float) ($clientPayments[$property['id']] ?? 0), 2),
                'out' => round((float) ($moved['out'] ?? 0), 2),
                'occupancy' => collect($this->occupancyTotals($unitsByProperty->get($property['id'], collect())))->only(['total', 'occupied', 'available', 'occupancyRate'])->all(),
            ];
        }, $properties);

        $elsewhere = [
            'in' => round((float) ($totals['in'] ?? 0) - array_sum(array_column($rows, 'in')), 2),
            'out' => round((float) ($totals['out'] ?? 0) - array_sum(array_column($rows, 'out')), 2),
        ];

        // Less than a fils a property is rounding, not money.
        return abs($elsewhere['in']) + abs($elsewhere['out']) > 0.01 * max(1, count($rows))
            ? [...$rows, ['id' => null, 'name' => null, 'code' => null, ...$elsewhere, 'occupancy' => null]]
            : $rows;
    }
}
