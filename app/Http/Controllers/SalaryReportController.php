<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\DescribesStaff;
use App\Http\Controllers\Concerns\FiltersReports;
use App\Models\Company;
use App\Models\SalaryPayment;
use App\Models\StaffRole;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The staff salaries report: each person's salary for each month of the
 * period, what was added to it and taken off, what has been paid and what
 * is left, then the same for each person, month and workplace. It is
 * narrowed by where they work, role, whether the salary is paid, how it was
 * paid, its amount and name; every figure follows every filter.
 *
 * Salaries are paid once the month is over, so it opens on last month.
 */
class SalaryReportController extends Controller
{
    use DescribesStaff, FiltersReports;

    private const DEFAULT_PERIOD = 'last_month';

    private const SORTS = ['month', 'name', 'net', 'left'];

    public function index(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Reports/Salaries', ['company' => null]);
        }

        $workplaces = $this->workplaceOptions($company);
        $roles = $this->roles($company);
        [$period, $filters] = $this->read($request, $workplaces, $roles);
        $this->prepareMonths($company, $period);

        $people = $this->people($company, $filters, $period);
        $isPeople = $filters['view'] === 'people';

        return Inertia::render('Reports/Salaries', [
            'company' => $this->reportCompany($company),
            'prepared' => $this->preparedBy($company, $request),
            'period' => $period,
            'filters' => $filters,
            'workplaces' => $workplaces->map(fn (array $workplace) => collect($workplace)->only(['value', 'type', 'label'])->all())->values(),
            'facets' => [
                'role' => $this->roleFacet($roles, $this->salaries($company, $filters, $period, 'role')),
                'status' => $this->facetOptions(SalaryPayment::STATUSES, $this->countBy($this->salaries($company, $filters, $period, 'status'), 'status')),
                'method' => $this->facetOptions(SalaryPayment::PAYMENT_METHODS, $this->countBy($this->salaries($company, $filters, $period, 'method'), 'payment_method')),
            ],
            'totals' => [...$this->sumsOf($this->salaries($company, $filters, $period)->toBase()->selectRaw(self::sums())->first()), 'people' => $people->count()],
            'months' => $this->salaries($company, $filters, $period)->toBase()
                ->groupBy('period')
                ->orderBy('period')
                ->selectRaw('period, '.self::sums())
                ->get()
                ->map(fn (object $month) => ['month' => substr((string) $month->period, 0, 7), ...$this->sumsOf($month)])
                ->all(),
            'byWorkplace' => $this->byWorkplace($people),
            'methods' => $this->paidByMethod($company, $filters, $period),
            'rows' => $isPeople
                ? $this->pageOf($this->sortedPeople($people, $filters), $request, $filters['perPage'])
                : $this->sorted($this->salaries($company, $filters, $period), $filters)
                    ->paginate($filters['perPage'])
                    ->withQueryString()
                    ->through($this->row(...)),
            'downloadLimit' => self::REPORT_DOWNLOAD_LIMIT,
        ]);
    }

    /**
     * Every salary the filters leave, and each person's total, for the
     * browser to make into a PDF or a spreadsheet in the user's language.
     */
    public function download(Request $request): JsonResponse
    {
        $company = Company::findOrFail($request->user()->company_id);
        [$period, $filters] = $this->read($request, $this->workplaceOptions($company), $this->roles($company));

        abort_if($this->salaries($company, $filters, $period)->count() > self::REPORT_DOWNLOAD_LIMIT, 422, 'Too many salaries for one download.');

        return response()->json([
            'rows' => $this->sorted($this->salaries($company, $filters, $period), $filters)->get()->map($this->row(...)),
            'people' => $this->sortedPeople($this->people($company, $filters, $period), $filters),
        ]);
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $workplaces
     * @param  Collection<int, StaffRole>  $roles
     * @return array{0: array<string, mixed>, 1: array<string, mixed>}
     */
    private function read(Request $request, Collection $workplaces, Collection $roles): array
    {
        $period = $this->periodFilter($request, self::DEFAULT_PERIOD);

        return [$period, [
            ...$this->reportFilters($request, [
                'role' => $roles->map(fn (StaffRole $role) => (string) $role->id)->all(),
                'status' => SalaryPayment::STATUSES,
                'method' => SalaryPayment::PAYMENT_METHODS,
            ], self::SORTS, $period, 'desc'),
            'workplace' => $this->oneOf($request, 'workplace', $workplaces->pluck('value')->all()),
            'view' => $this->oneOf($request, 'view', ['people']),
        ]];
    }

    /**
     * Work out the salaries of the months gone by in the period that have
     * none yet, as the payroll page does when it opens on them, so a month
     * nobody has looked at does not read as one with nothing to pay.
     *
     * @param  array{from: ?string, to: ?string}  $period
     */
    private function prepareMonths(Company $company, array $period): void
    {
        $lastMonth = CarbonImmutable::today()->startOfMonth()->subMonthNoOverflow();
        $first = SalaryPayment::firstMonth($company)->max(CarbonImmutable::parse($period['from'] ?? '0001-01-01')->startOfMonth());
        $last = $lastMonth->min(CarbonImmutable::parse($period['to'] ?? $lastMonth)->startOfMonth());
        $kept = $company->salaryPayments()->toBase()->distinct()->pluck('period')->map(fn (mixed $month) => substr((string) $month, 0, 7))->all();

        for ($month = $first; $month->lte($last); $month = $month->addMonthNoOverflow()) {
            if (! in_array($month->format('Y-m'), $kept, true)) {
                SalaryPayment::prepareMonth($company, $month);
            }
        }
    }

    /**
     * The salaries for the period's months that the filters leave, but the
     * one named in `$except`.
     *
     * @param  array<string, mixed>  $filters
     * @param  array{from: ?string, to: ?string}  $period
     * @return HasMany<SalaryPayment, Company>
     */
    private function salaries(Company $company, array $filters, array $period, ?string $except = null): HasMany
    {
        $search = $filters['search'];
        [$level, $workplaceId] = [...explode(':', $filters['workplace']), null];

        return $this->wherePeriod($company->salaryPayments(), 'salary_payments.period', [
            'from' => $period['from'] === null ? null : substr($period['from'], 0, 7).'-01',
            'to' => $period['to'],
        ])
            ->whereHas('staffMember', fn (Builder $staff) => $staff
                ->withTrashed()
                ->when($search !== '', fn (Builder $staff) => $staff->where(fn (Builder $staff) => $staff->whereLike('full_name', "%{$search}%")->orWhereLike('employee_number', "%{$search}%")))
                ->when($except !== 'role' && $filters['role'] !== [], fn (Builder $staff) => $staff->whereIn('staff_role_id', $filters['role']))
                ->when($level === 'head_office', fn (Builder $staff) => $staff->where('work_level', 'head_office'))
                ->when($level === 'office', fn (Builder $staff) => $staff->where('work_level', 'regional')->where('regional_office_id', $workplaceId))
                ->when($level === 'property', fn (Builder $staff) => $staff->where('work_level', 'site')->where('property_id', $workplaceId)))
            ->when($except !== 'status' && $filters['status'] !== [], fn (Builder $query) => $query->whereIn('salary_payments.status', $filters['status']))
            ->when($except !== 'method' && $filters['method'] !== [], fn (Builder $query) => $query->whereIn('salary_payments.payment_method', $filters['method']))
            // Cast, or SQLite compares the amounts as text.
            ->when($filters['min'] !== '', fn (Builder $query) => $query->whereRaw('net_pay >= cast(? as decimal(14, 2))', [$filters['min']]))
            ->when($filters['max'] !== '', fn (Builder $query) => $query->whereRaw('net_pay <= cast(? as decimal(14, 2))', [$filters['max']]));
    }

    /**
     * @param  HasMany<SalaryPayment, Company>  $salaries
     * @param  array<string, mixed>  $filters
     * @return HasMany<SalaryPayment, Company>
     */
    private function sorted(HasMany $salaries, array $filters): HasMany
    {
        $name = fn () => DB::table('staff_members')->select('full_name')->whereColumn('staff_members.id', 'salary_payments.staff_member_id');
        $order = $filters['order'];

        match ($filters['sort']) {
            'name' => $salaries->orderBy($name(), $order)->orderByDesc('period'),
            'net' => $salaries->orderBy('net_pay', $order)->orderByDesc('period')->orderBy($name()),
            'left' => $salaries->orderByRaw("net_pay - amount_paid {$order}")->orderByDesc('period')->orderBy($name()),
            default => $salaries->orderBy('period', $order)->orderBy($name()),
        };

        return $salaries->orderBy('id')->with(['staffMember' => fn ($query) => $query->withTrashed()->with(self::staffRelations())]);
    }

    /**
     * The figures added up for any group of salaries.
     */
    private static function sums(): string
    {
        return "count(*) as salaries, sum(gross_salary) as gross, sum(absence_deduction) as unpaid_leave, sum(deductions) as deductions, sum(additions) as additions, sum(bonuses) as bonuses, sum(net_pay) as net, sum(amount_paid) as paid, sum(case when status = 'paid' then 1 else 0 end) as settled, sum(case when status = 'paid' then 0 else net_pay - amount_paid end) as remaining";
    }

    /**
     * @return array{salaries: int, settled: int, gross: float, unpaidLeave: float, deductions: float, additions: float, bonuses: float, net: float, paid: float, left: float}
     */
    private function sumsOf(object $sums): array
    {
        $amount = fn (string $column) => round((float) $sums->{$column}, 2);

        return [
            'salaries' => (int) $sums->salaries,
            'settled' => (int) $sums->settled,
            'gross' => $amount('gross'),
            'unpaidLeave' => $amount('unpaid_leave'),
            'deductions' => $amount('deductions'),
            'additions' => $amount('additions'),
            'bonuses' => $amount('bonuses'),
            'net' => $amount('net'),
            'paid' => $amount('paid'),
            'left' => $amount('remaining'),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function row(SalaryPayment $salary): array
    {
        return [
            'key' => "salary-{$salary->id}",
            'month' => $salary->period->format('Y-m'),
            'staff' => self::personDetails($salary->staffMember),
            'gross' => (float) $salary->gross_salary,
            'unpaidLeave' => (float) $salary->absence_deduction,
            'deductions' => (float) $salary->deductions,
            'additions' => (float) $salary->additions,
            'bonuses' => (float) $salary->bonuses,
            'net' => (float) $salary->net_pay,
            'paid' => (float) $salary->amount_paid,
            'left' => round($salary->remaining(), 2),
            'status' => $salary->status,
            'paidOn' => $salary->paid_on?->toDateString(),
            'method' => $salary->payment_method,
        ];
    }

    /**
     * Each person's salaries added up, in the order staff pages list them.
     *
     * @param  array<string, mixed>  $filters
     * @param  array{from: ?string, to: ?string}  $period
     * @return Collection<int, array<string, mixed>>
     */
    private function people(Company $company, array $filters, array $period): Collection
    {
        $sums = $this->salaries($company, $filters, $period)->toBase()
            ->groupBy('staff_member_id')
            ->selectRaw('staff_member_id, '.self::sums())
            ->get()
            ->keyBy('staff_member_id');

        return $this->inStaffOrder($company->staffMembers())
            ->withTrashed()
            ->whereIn('id', $sums->keys())
            ->with(self::staffRelations())
            ->get()
            ->toBase()
            ->map(fn ($member) => ['key' => "person-{$member->id}", 'staff' => self::personDetails($member), ...$this->sumsOf($sums[$member->id])]);
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $people
     * @param  array<string, mixed>  $filters
     * @return Collection<int, array<string, mixed>>
     */
    private function sortedPeople(Collection $people, array $filters): Collection
    {
        $isDescending = $filters['order'] === 'desc';

        return match ($filters['sort']) {
            'name' => $people->sortBy(fn (array $person) => mb_strtolower($person['staff']['name']), SORT_REGULAR, $isDescending)->values(),
            'net', 'left' => $people->sortBy($filters['sort'], SORT_REGULAR, $isDescending)->values(),
            default => $people,
        };
    }

    /**
     * The salaries of the staff at each workplace, in the order staff pages
     * list them.
     *
     * @param  Collection<int, array<string, mixed>>  $people
     * @return list<array<string, mixed>>
     */
    private function byWorkplace(Collection $people): array
    {
        return $people
            ->groupBy(fn (array $person) => $person['staff']['workplace']['key'])
            ->map(fn (Collection $staff) => [
                ...$staff->first()['staff']['workplace'],
                'people' => $staff->count(),
                ...collect(['gross', 'net', 'paid', 'left'])->mapWithKeys(fn (string $column) => [$column => round($staff->sum($column), 2)])->all(),
            ])
            ->values()
            ->all();
    }

    /**
     * What was paid towards the salaries, by how it was paid.
     *
     * @param  array<string, mixed>  $filters
     * @param  array{from: ?string, to: ?string}  $period
     * @return list<array{method: string, count: int, amount: float}>
     */
    private function paidByMethod(Company $company, array $filters, array $period): array
    {
        $paid = DB::table('salary_payouts')
            ->whereIn('salary_payment_id', $this->salaries($company, $filters, $period)->toBase()->select('salary_payments.id'))
            ->groupBy('payment_method')
            ->selectRaw('payment_method, count(*) as aggregate, sum(amount) as total')
            ->get()
            ->keyBy('payment_method');

        return collect(SalaryPayment::PAYMENT_METHODS)
            ->filter(fn (string $method) => $paid->has($method))
            ->map(fn (string $method) => ['method' => $method, 'count' => (int) $paid[$method]->aggregate, 'amount' => round((float) $paid[$method]->total, 2)])
            ->values()
            ->all();
    }

    /**
     * The roles the company's staff have had.
     *
     * @return Collection<int, StaffRole>
     */
    private function roles(Company $company): Collection
    {
        return StaffRole::query()
            ->whereIn('id', $company->staffMembers()->withTrashed()->toBase()->select('staff_role_id'))
            ->orderBy('sort_order')
            ->get(['id', 'name', 'slug'])
            ->toBase();
    }

    /**
     * @param  Collection<int, StaffRole>  $roles
     * @param  HasMany<SalaryPayment, Company>  $salaries
     * @return list<array<string, mixed>>
     */
    private function roleFacet(Collection $roles, HasMany $salaries): array
    {
        $counts = $salaries->toBase()
            ->join('staff_members', 'staff_members.id', '=', 'salary_payments.staff_member_id')
            ->groupBy('staff_members.staff_role_id')
            ->selectRaw('staff_members.staff_role_id as value, count(*) as aggregate')
            ->pluck('aggregate', 'value');

        return $roles->map(fn (StaffRole $role) => ['value' => (string) $role->id, 'name' => $role->name, 'slug' => $role->slug, 'count' => (int) ($counts[$role->id] ?? 0)])->all();
    }
}
