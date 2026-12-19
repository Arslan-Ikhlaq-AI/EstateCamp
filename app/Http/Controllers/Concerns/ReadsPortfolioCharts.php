<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Company;
use App\Models\Invoice;
use App\Models\MaintenanceJob;
use App\Models\SalaryPayment;
use App\Models\StaffMember;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

/**
 * What the analyze page charts besides money moved: how full the units are,
 * the agreements in force, the rent charged and paid, repairs, and the
 * staff with their salaries and attendance, over the same days, weeks or
 * months as the money. Salaries are always by month, as they are paid.
 *
 * Each chart has its figures for every property shown (`all`), for each one
 * (`properties`, by id) and for a property with nothing to count (`none`).
 * A chart the user may not see the pages of is null. The figures are read
 * as the reports read them: units as the occupancy report, agreements as
 * the contracts report and salaries as the salaries report.
 */
trait ReadsPortfolioCharts
{
    use ReadsAgreements, ReadsUnitOccupancy;

    public const PORTFOLIO_CHARTS = ['occupancy', 'agreements', 'rent', 'repairs', 'salaries', 'attendance', 'staff'];

    /**
     * The kinds of agreement charted, each with what lets someone see it.
     */
    private const AGREEMENT_PERMISSIONS = [
        'contract' => 'contracts.view', 'short_term' => 'rentals.view', 'head_lease' => 'head_leases.view', 'maintenance' => 'amc_visits.view',
    ];

    /**
     * @param  array{from: string, to: string}  $period
     * @param  list<array{from: string, to: string}>  $steps  The days, weeks or months charted.
     * @param  callable(string): int  $stepOf  Which step a date is in.
     * @param  Collection<int, int>  $shownIds  The properties shown, as keys.
     * @param  bool  $withUnplaced  Whether what belongs to no property, such as head office staff, counts in `all`.
     * @param  list<string>  $only  The charts to read; the others are null.
     * @return array{steps: list<array{from: string, to: string}>, on: string, occupancy: ?array<string, mixed>, agreements: ?array<string, mixed>, rent: ?array<string, mixed>, repairs: ?array<string, mixed>, salaries: ?array<string, mixed>, attendance: ?array<string, mixed>, staff: ?array<string, mixed>}
     */
    protected function portfolioCharts(Company $company, array $period, array $steps, callable $stepOf, Collection $shownIds, bool $withUnplaced, array $only = self::PORTFOLIO_CHARTS): array
    {
        $scoped = fn (Collection $rows, callable $read) => $this->byProperty($rows, $shownIds, $withUnplaced, $read);
        $permissions = ['rent' => 'invoices.view', 'repairs' => 'maintenance.view', 'salaries' => 'salaries.view', 'attendance' => 'attendance.view', 'staff' => 'staff.view'];
        $chart = fn (string $name, callable $read) => in_array($name, $only, true) && (! isset($permissions[$name]) || Gate::allows($permissions[$name])) ? $read() : null;

        return [
            'steps' => $steps,
            'on' => $this->occupancyDays($period)['on']->toDateString(),
            'occupancy' => $chart('occupancy', fn () => $this->occupancyChart($company, $period, $steps, $scoped)),
            'agreements' => $chart('agreements', fn () => $this->agreementsChart($company, $steps, $scoped)),
            'rent' => $chart('rent', fn () => $this->rentChart($company, $steps, $stepOf, $scoped)),
            'repairs' => $chart('repairs', fn () => $this->repairsChart($company, $steps, $stepOf, $scoped)),
            'salaries' => $chart('salaries', fn () => $this->salariesChart($company, $steps, $scoped)),
            'attendance' => $chart('attendance', fn () => $this->attendanceChart($company, $steps, $stepOf, $scoped)),
            'staff' => $chart('staff', fn () => $this->staffChart($company, $this->stepDays($steps), $scoped)),
        ];
    }

    /**
     * The day each step is read on: its last, or today while it is running
     * or still to come.
     *
     * @param  list<array{from: string, to: string}>  $steps
     * @return list<string>
     */
    private function stepDays(array $steps): array
    {
        return array_map(fn (array $step) => min($step['to'], today()->toDateString()), $steps);
    }

    /**
     * `$read` over all the rows shown, over each property's, and over none.
     * A row says where it belongs in `propertyIds`, empty for no property.
     *
     * @param  Collection<int, array<string, mixed>>  $rows
     * @param  Collection<int, int>  $shownIds
     * @return array{all: mixed, properties: array<int, mixed>, none: mixed}
     */
    private function byProperty(Collection $rows, Collection $shownIds, bool $withUnplaced, callable $read): array
    {
        $shown = $rows->filter(fn (array $row) => $row['propertyIds'] === [] ? $withUnplaced : $shownIds->hasAny($row['propertyIds']));
        $each = [];

        foreach ($shown as $row) {
            foreach ($row['propertyIds'] as $propertyId) {
                if (isset($shownIds[$propertyId])) {
                    $each[$propertyId][] = $row;
                }
            }
        }

        return ['all' => $read($shown), 'properties' => array_map(fn (array $rows) => $read(collect($rows)), $each), 'none' => $read(collect())];
    }

    /**
     * What `$rows` add up to in each of `$count` steps: each row adds its
     * `amounts` to its `step`.
     *
     * @param  Collection<int, array<string, mixed>>  $rows
     * @param  list<string>  $kinds
     * @return list<array<string, float>>
     */
    private function sumsByStep(Collection $rows, int $count, array $kinds): array
    {
        $sums = array_fill(0, $count, array_fill_keys($kinds, 0.0));

        foreach ($rows as $row) {
            foreach ($row['amounts'] as $kind => $amount) {
                if (isset($sums[$row['step']][$kind])) {
                    $sums[$row['step']][$kind] += $amount;
                }
            }
        }

        return array_map(fn (array $amounts) => array_map(fn (float $amount) => round($amount, 2), $amounts), $sums);
    }

    /**
     * Units let at the end of each step, and how full they are on the day
     * the period is read on, in all and by kind.
     *
     * @param  array{from: string, to: string}  $period
     * @param  list<array{from: string, to: string}>  $steps
     * @return array<string, mixed>|null
     */
    private function occupancyChart(Company $company, array $period, array $steps, callable $scoped): ?array
    {
        $kinds = array_values(array_filter(self::OCCUPANCY_KINDS, fn (string $kind) => Gate::allows("{$kind}s.view")));

        if ($kinds === []) {
            return null;
        }

        $units = $this->unitsOver($company, $this->occupancyDays($period), null, $kinds)->map(fn (array $unit) => [...$unit, 'propertyIds' => [$unit['propertyId']]]);
        $read = ['total', 'occupied', 'available', 'outOfService', 'occupancyRate'];

        return $scoped($units, fn (Collection $units) => [
            ...collect($this->occupancyTotals($units))->only([...$read, 'people', 'lostRent'])->all(),
            'kinds' => array_map(fn (string $kind) => ['kind' => $kind, ...collect($this->occupancyTotals($units->where('kind', $kind)))->only($read)->all()], $kinds),
            'steps' => array_map(fn (string $day) => $this->unitsLetOn($units, $day), $this->stepDays($steps)),
        ]);
    }

    /**
     * Agreements in force at the end of each step, by kind, and those in
     * force at the end of the last one with 60 days or less to go. One
     * renting in several properties counts once, and at each of them.
     *
     * @param  list<array{from: string, to: string}>  $steps
     * @return array<string, mixed>|null
     */
    private function agreementsChart(Company $company, array $steps, callable $scoped): ?array
    {
        $kinds = array_keys(array_filter(self::AGREEMENT_PERMISSIONS, fn (string $permission) => Gate::allows($permission)));

        if ($kinds === []) {
            return null;
        }

        $days = $this->stepDays($steps);
        $lastDay = end($days);
        $soon = CarbonImmutable::parse($lastDay)->addDays(self::ENDING_SOON_DAYS)->toDateString();
        $agreements = $this->agreementRows($company)->whereIn('kind', $kinds)->where('state', '!=', 'draft')->values();
        $inForceOn = fn (Collection $agreements, string $day) => $agreements->filter(fn (array $agreement) => $agreement['startsOn'] <= $day && ($agreement['endsOn'] ?? $day) >= $day);

        return ['kinds' => $kinds, ...$scoped($agreements, fn (Collection $agreements) => [
            'steps' => array_map(function (string $day) use ($agreements, $inForceOn, $kinds) {
                $inForce = $inForceOn($agreements, $day)->countBy('kind');

                return collect($kinds)->mapWithKeys(fn (string $kind) => [$kind => $inForce->get($kind, 0)])->all();
            }, $days),
            'ending' => $inForceOn($agreements, $lastDay)->filter(fn (array $agreement) => $agreement['endsOn'] !== null && $agreement['endsOn'] <= $soon)->count(),
        ])];
    }

    /**
     * Rent charged to clients, by when it was due: paid, and still to
     * pay. A contract's invoice is shared among its properties.
     *
     * @param  list<array{from: string, to: string}>  $steps
     * @return array<string, mixed>
     */
    private function rentChart(Company $company, array $steps, callable $stepOf, callable $scoped): array
    {
        $shares = $this->contractShares($company)->get()->groupBy('contract_id');
        $rows = $company->invoices()
            ->whereIn('kind', ['contract', 'rental'])
            ->whereNot('status', 'void')
            ->whereDate('due_date', '>=', $steps[0]['from'])
            ->whereDate('due_date', '<=', end($steps)['to'])
            ->get(['contract_id', 'property_id', 'due_date', 'total', 'amount_paid'])
            ->toBase()
            ->flatMap(function (Invoice $invoice) use ($shares, $stepOf) {
                $parts = $invoice->contract_id === null
                    ? [$invoice->property_id => 1.0]
                    : $shares->get($invoice->contract_id, collect())->pluck('share', 'property_id')->all();
                $left = max(0, (float) $invoice->total - (float) $invoice->amount_paid);

                return collect($parts)->map(fn (mixed $share, int $propertyId) => [
                    'propertyIds' => [$propertyId],
                    'step' => $stepOf($invoice->due_date->toDateString()),
                    'amounts' => ['paid' => ((float) $invoice->total - $left) * $share, 'left' => $left * $share],
                    'late' => $invoice->due_date->lt(today()) ? $left * $share : 0.0,
                ])->values();
            });

        return $scoped($rows, fn (Collection $rows) => ['steps' => $this->sumsByStep($rows, count($steps), ['paid', 'left']), 'late' => round((float) $rows->sum('late'), 2)]);
    }

    /**
     * Repairs by when they were reported: finished, and not yet.
     * Cancelled ones are left out.
     *
     * @param  list<array{from: string, to: string}>  $steps
     * @return array<string, mixed>
     */
    private function repairsChart(Company $company, array $steps, callable $stepOf, callable $scoped): array
    {
        $rows = $company->maintenanceJobs()
            ->with('status:id,stage')
            ->whereDate('reported_on', '>=', $steps[0]['from'])
            ->whereDate('reported_on', '<=', end($steps)['to'])
            ->get(['id', 'property_id', 'maintenance_status_id', 'reported_on'])
            ->toBase()
            ->reject(fn (MaintenanceJob $job) => $job->status?->stage === 'cancelled')
            ->map(fn (MaintenanceJob $job) => [
                'propertyIds' => [$job->property_id],
                'step' => $stepOf($job->reported_on->toDateString()),
                'amounts' => [$job->status?->stage === 'completed' ? 'finished' : 'open' => 1],
            ]);

        return $scoped($rows, fn (Collection $rows) => ['steps' => $this->sumsByStep($rows, count($steps), ['finished', 'open'])]);
    }

    /**
     * Salaries by the month they are for: paid, and still to pay. They have
     * steps of their own, the whole months charted.
     *
     * @param  list<array{from: string, to: string}>  $steps
     * @return array<string, mixed>
     */
    private function salariesChart(Company $company, array $steps, callable $scoped): array
    {
        $months = $this->monthsOver($steps[0]['from'], end($steps)['to']);
        $places = $company->staffMembers()->withTrashed()->pluck('property_id', 'id');
        $rows = $company->salaryPayments()
            ->whereDate('period', '>=', "{$months[0]}-01")
            ->whereDate('period', '<=', end($months).'-01')
            ->get(['staff_member_id', 'period', 'net_pay', 'amount_paid'])
            ->toBase()
            ->map(fn (SalaryPayment $salary) => [
                'propertyIds' => array_filter([$places->get($salary->staff_member_id)]),
                'step' => array_search($salary->period->format('Y-m'), $months, true),
                'amounts' => ['paid' => (float) $salary->amount_paid, 'left' => max(0, (float) $salary->net_pay - (float) $salary->amount_paid)],
            ]);

        return [
            'steps' => array_map(fn (string $month) => ['from' => "{$month}-01", 'to' => CarbonImmutable::parse("{$month}-01")->endOfMonth()->toDateString()], $months),
            ...$scoped($rows, fn (Collection $rows) => ['steps' => $this->sumsByStep($rows, count($months), ['paid', 'left'])]),
        ];
    }

    /**
     * Days marked on the attendance sheet in each step, by how. Days off
     * are left out.
     *
     * @param  list<array{from: string, to: string}>  $steps
     * @return array<string, mixed>
     */
    private function attendanceChart(Company $company, array $steps, callable $stepOf, callable $scoped): array
    {
        $kinds = ['present', 'half_day', 'leave', 'absent'];
        $rows = $company->staffAttendances()
            ->join('staff_members', 'staff_members.id', '=', 'staff_attendances.staff_member_id')
            ->whereDate('work_date', '>=', $steps[0]['from'])
            ->whereDate('work_date', '<=', end($steps)['to'])
            ->whereNot('staff_attendances.status', 'day_off')
            ->groupBy('staff_members.property_id', 'work_date', 'staff_attendances.status')
            ->toBase()
            ->get(['staff_members.property_id', 'work_date', 'staff_attendances.status', DB::raw('count(*) as days')])
            ->map(fn (object $row) => [
                'propertyIds' => array_filter([$row->property_id]),
                'step' => $stepOf(substr((string) $row->work_date, 0, 10)),
                'amounts' => [$row->status === 'unpaid_leave' ? 'leave' : $row->status => (int) $row->days],
            ]);

        return $scoped($rows, fn (Collection $rows) => ['steps' => $this->sumsByStep($rows, count($steps), $kinds)]);
    }

    /**
     * The people employed at the end of the last of `$days` by their role,
     * the most common first, and how many were on leave. Roles and where
     * people work are as they are now, since no history of them is kept.
     *
     * @param  list<string>  $days
     * @return array<string, mixed>
     */
    private function staffChart(Company $company, array $days, callable $scoped): array
    {
        $on = end($days);
        $isToday = $on === today()->toDateString();
        $away = $isToday ? collect() : $company->staffLeaves()->where('status', 'approved')->whereDate('starts_on', '<=', $on)->whereDate('ends_on', '>=', $on)->pluck('staff_member_id')->flip();

        $rows = $company->staffMembers()->withTrashed()->with('role:id,name')
            ->get(['id', 'property_id', 'work_level', 'staff_role_id', 'status', 'joined_on', 'left_on', 'deleted_at'])
            ->toBase()
            ->filter(fn (StaffMember $person) => $this->isEmployedOn($person, $on, $isToday))
            ->map(fn (StaffMember $person) => [
                'propertyIds' => array_filter([$person->property_id]),
                'role' => (string) $person->role?->name,
                'isOnLeave' => $isToday ? $person->status === 'on_leave' : isset($away[$person->id]),
            ]);

        return ['on' => $on, ...$scoped($rows, fn (Collection $rows) => [
            'total' => $rows->count(),
            'onLeave' => $rows->where('isOnLeave', true)->count(),
            'roles' => $rows->countBy('role')->sortDesc()->map(fn (int $count, string $role) => ['name' => $role, 'count' => $count])->values()->all(),
        ])];
    }

    /**
     * Whether someone worked for the company on a day: today by their
     * status, on one gone by from the day they joined until they left or
     * their record was deleted.
     */
    private function isEmployedOn(StaffMember $person, string $on, bool $isToday): bool
    {
        $hasLeft = in_array($person->status, StaffMember::LEFT_STATUSES, true);

        if ($isToday) {
            return ! $person->trashed() && ! $hasLeft;
        }

        return ($person->joined_on === null || $person->joined_on->toDateString() <= $on)
            && (! $hasLeft || $person->left_on?->toDateString() > $on)
            && (! $person->trashed() || $person->deleted_at->toDateString() > $on);
    }
}
