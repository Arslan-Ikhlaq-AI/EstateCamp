<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\DescribesStaff;
use App\Http\Requests\PayrollMonthRequest;
use App\Http\Requests\SalaryAdjustmentRequest;
use App\Http\Requests\SalaryPaymentRequest;
use App\Models\Company;
use App\Models\SalaryPayment;
use App\Models\SalaryPayout;
use App\Models\StaffMember;
use App\Models\StaffRole;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Payroll: each month's salaries, every staff member's fixed monthly
 * salary less any unpaid leave, adjusted by hand for overtime and
 * deductions, then paid in full or in parts, each payment with
 * its day, method, an optional proof and an optional bonus.
 */
class PayrollController extends Controller
{
    use DescribesStaff;

    /**
     * Show a month's payroll (`month` as YYYY-MM): everyone with pay due
     * that month, what is paid and what is left. A month's salaries are
     * paid once it is over, so it opens on last month: in December, the
     * staff who worked in November.
     * From the payroll's first month on (see SalaryPayment::firstMonth()),
     * the month is worked out again as it opens, so new staff
     * and leave show at once; salaries paid in part or in full stay as they
     * are. An earlier month is only prepared when asked.
     */
    public function index(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Staff/Payroll', ['company' => null]);
        }

        $currentMonth = CarbonImmutable::today()->startOfMonth();
        $dueMonth = $currentMonth->subMonthNoOverflow();
        $month = $this->queryDate($request->query('month'), 'Y-m')?->startOfMonth()->min($currentMonth) ?? $dueMonth;
        $isKept = $month->gte(SalaryPayment::firstMonth($company));

        if ($isKept) {
            SalaryPayment::prepareMonth($company, $month);
        }

        $salaries = $company->salaryPayments()
            ->whereDate('period', $month)
            ->with(['staffMember' => fn ($query) => $query->withTrashed()->with(self::staffRelations()), 'payouts.paidBy:id,name'])
            ->get()
            ->sortBy(fn (SalaryPayment $salary) => sprintf(
                '%d-%05d-%s',
                array_search($salary->staffMember->work_level, StaffRole::LEVELS, true),
                $salary->staffMember->role->sort_order,
                Str::lower($salary->staffMember->full_name),
            ))
            ->values();
        $paid = $salaries->filter(fn (SalaryPayment $salary) => $salary->isPaid());
        $total = fn ($salaries, string $column) => round($salaries->sum(fn (SalaryPayment $salary) => (float) $salary->{$column}), 2);

        return Inertia::render('Staff/Payroll', [
            'company' => ['currency' => $company->default_currency],
            'month' => $month->format('Y-m'),
            'currentMonth' => $currentMonth->format('Y-m'),
            'dueMonth' => $dueMonth->format('Y-m'),
            'salaries' => $salaries->map(fn (SalaryPayment $salary) => [
                ...self::salaryDetails($salary),
                'staff' => [...self::personDetails($salary->staffMember), 'paymentMethod' => $salary->staffMember->salary_payment_method],
            ]),
            'summary' => [
                'count' => $salaries->count(),
                'earned' => $total($salaries, 'earned_salary'),
                'deductions' => round($total($salaries, 'absence_deduction') + $total($salaries, 'deductions'), 2),
                'additions' => $total($salaries, 'additions'),
                'bonuses' => $total($salaries, 'bonuses'),
                'net' => $total($salaries, 'net_pay'),
                'paid' => ['count' => $paid->count(), 'amount' => $total($salaries, 'amount_paid')],
                'remaining' => ['count' => $salaries->count() - $paid->count(), 'amount' => round($salaries->sum(fn (SalaryPayment $salary) => $salary->remaining()), 2)],
                'statuses' => collect(SalaryPayment::STATUSES)->mapWithKeys(fn (string $status) => [$status => $salaries->where('status', $status)->count()]),
            ],
            // Staff employed in the month with nothing due: no salary set, or unpaid leave the whole month.
            'nothingDue' => $isKept
                ? $company->staffMembers()
                    ->employedBetween($month, $month->endOfMonth())
                    ->whereNotIn('id', $salaries->pluck('staff_member_id'))
                    ->orderBy('full_name')
                    ->get(['id', 'full_name'])
                    ->map(fn (StaffMember $member) => ['id' => $member->id, 'name' => $member->full_name])
                : [],
            // A month before the payroll's first one is only prepared when asked.
            'canPrepare' => ! $isKept,
            'paymentMethods' => $request->user()->outgoingMethods(SalaryPayment::PAYMENT_METHODS),
            // Supervisors see the payroll; staff admins prepare and pay it.
            'canManage' => Gate::allows('payroll.manage'),
        ]);
    }

    /**
     * Prepare a month's payroll, such as one from before the payroll's first
     * month, or work it out again with the latest salaries and leave;
     * salaries paid in part or in full stay as they are.
     */
    public function store(PayrollMonthRequest $request): RedirectResponse
    {
        $month = $request->month();
        $count = SalaryPayment::prepareMonth($this->currentCompany($request), $month);

        return to_route('payroll.index', ['month' => $month->format('Y-m')])
            ->with('success', "The payroll for {$month->format('F Y')} is ready: {$count} ".Str::plural('salary', $count).'.');
    }

    /**
     * Add overtime or a deduction to a salary not yet paid in full.
     */
    public function update(SalaryAdjustmentRequest $request, SalaryPayment $salaryPayment): RedirectResponse
    {
        $salaryPayment->fill($request->validated());
        $salaryPayment->refreshNetPay();
        $salaryPayment->refreshStatus();
        $salaryPayment->save();

        return back()->with('success', "The salary of {$salaryPayment->staffMember->full_name} was updated.");
    }

    /**
     * Record money paid towards one salary: all that is left makes it paid,
     * less makes it partly paid. Without a method, it is paid the way the
     * staff member is usually paid. A bonus given with it is paid on top.
     */
    public function pay(SalaryPaymentRequest $request, SalaryPayment $salaryPayment): RedirectResponse
    {
        $amount = round((float) $request->validated('amount'), 2);
        $bonus = $request->bonus();
        $wasPaid = $salaryPayment->isPaid();
        $proof = $request->hasFile('proof') ? SalaryPayout::storeProof($request->file('proof'), $salaryPayment->company_id) : null;

        $salaryPayment->recordPayout(
            $request->date('paid_on'),
            $amount,
            $request->validated('payment_method') ?? $salaryPayment->staffMember?->salary_payment_method,
            $request->validated('reference'),
            $proof,
            $request->user(),
            $bonus,
            $request->validated('bonus_reason'),
        );

        $name = $salaryPayment->staffMember->full_name;
        $withBonus = $bonus > 0 ? ' A bonus of '.number_format($bonus, 2).' was given with it.' : '';

        return back()->with('success', match (true) {
            $wasPaid => 'A bonus of '.number_format($bonus, 2)." was given to {$name}.",
            $salaryPayment->isPaid() => "{$name}'s salary is paid in full.{$withBonus}",
            default => number_format($amount, 2)." paid towards {$name}'s salary. ".number_format($salaryPayment->remaining(), 2).' is still to pay.'.$withBonus,
        });
    }

    /**
     * Take back a bonus given by mistake with one payment of a salary. The
     * salary paid with it stays; a payment that was the bonus alone goes.
     *
     * @throws ValidationException When the payment carries no bonus.
     */
    public function removeBonus(Request $request, SalaryPayment $salaryPayment, SalaryPayout $salaryPayout): RedirectResponse
    {
        $this->ensureSameCompany($request, $salaryPayment);
        abort_unless($salaryPayout->salary_payment_id === $salaryPayment->id, 404);

        if ((float) $salaryPayout->bonus <= 0) {
            throw ValidationException::withMessages(['salary' => 'This payment has no bonus.']);
        }

        $bonus = (float) $salaryPayout->bonus;
        $salaryPayment->removeBonus($salaryPayout);

        return back()->with('success', 'The bonus of '.number_format($bonus, 2)." was taken off {$salaryPayment->staffMember->full_name}'s salary.");
    }

    /**
     * Pay what is left of every salary in a month not yet paid in full, the
     * same day, with the same reference and proof.
     *
     * @throws ValidationException When every salary in the month is already paid.
     */
    public function payAll(SalaryPaymentRequest $request): RedirectResponse
    {
        $month = $request->month();
        $open = $this->currentCompany($request)->salaryPayments()
            ->whereDate('period', $month)
            ->whereIn('status', ['pending', 'partial'])
            ->with('staffMember:id,salary_payment_method')
            ->get()
            ->filter(fn (SalaryPayment $salary) => $salary->remaining() > 0);

        if ($open->isEmpty()) {
            throw ValidationException::withMessages(['salary' => "Every salary for {$month->format('F Y')} is already paid."]);
        }

        $total = round($open->sum(fn (SalaryPayment $salary) => $salary->remaining()), 2);
        $proof = $request->hasFile('proof') ? SalaryPayout::storeProof($request->file('proof'), $this->currentCompany($request)->id) : null;

        DB::transaction(fn () => $open->each(fn (SalaryPayment $salary) => $salary->recordPayout(
            $request->date('paid_on'),
            $salary->remaining(),
            $request->validated('payment_method') ?? $salary->staffMember?->salary_payment_method,
            $request->validated('reference'),
            $proof,
            $request->user(),
        )));

        return back()->with('success', "{$open->count()} ".Str::plural('salary', $open->count())." for {$month->format('F Y')} paid in full, ".number_format($total, 2).' in total.');
    }

    /**
     * Mark a salary as unpaid again, removing the payments recorded by
     * mistake and any bonuses given with them.
     *
     * @throws ValidationException When nothing was paid towards the salary.
     */
    public function unpay(Request $request, SalaryPayment $salaryPayment): RedirectResponse
    {
        $this->ensureSameCompany($request, $salaryPayment);

        if (! $salaryPayment->hasPayments()) {
            throw ValidationException::withMessages(['salary' => 'Nothing has been paid towards this salary yet.']);
        }

        $salaryPayment->markUnpaid();

        return back()->with('success', "{$salaryPayment->staffMember->full_name}'s salary is unpaid again.");
    }

    /**
     * The proof of one payment of a salary: a screenshot, receipt or invoice.
     */
    public function proof(Request $request, SalaryPayment $salaryPayment, SalaryPayout $salaryPayout): StreamedResponse
    {
        $this->ensureSameCompany($request, $salaryPayment);

        $path = $salaryPayout->proof_path;

        abort_unless($salaryPayout->salary_payment_id === $salaryPayment->id && $path && Storage::disk(SalaryPayout::PROOF_DISK)->exists($path), 404);

        return Storage::disk(SalaryPayout::PROOF_DISK)->response($path, $salaryPayout->proof_name, ['Cache-Control' => 'private, max-age=3600']);
    }

    /**
     * One salary as the payroll and a staff member's page show it.
     *
     * @return array<string, mixed>
     */
    public static function salaryDetails(SalaryPayment $salary): array
    {
        return [
            'id' => $salary->id,
            'period' => $salary->period->format('Y-m'),
            'basicSalary' => (float) $salary->basic_salary,
            'allowances' => (float) $salary->allowances,
            'grossSalary' => (float) $salary->gross_salary,
            'daysInMonth' => $salary->days_in_month,
            'payableDays' => $salary->payable_days,
            'attendance' => $salary->attendance_counts ?? [],
            'earned' => (float) $salary->earned_salary,
            'absenceDeduction' => (float) $salary->absence_deduction,
            'additions' => (float) $salary->additions,
            'bonuses' => (float) $salary->bonuses,
            'deductions' => (float) $salary->deductions,
            'netPay' => (float) $salary->net_pay,
            'amountPaid' => (float) $salary->amount_paid,
            'remaining' => $salary->remaining(),
            'status' => $salary->status,
            'paidOn' => $salary->paid_on?->toDateString(),
            'paymentMethod' => $salary->payment_method,
            'reference' => $salary->reference,
            'note' => $salary->note,
            // Each payment, oldest first, when they were loaded.
            'payouts' => $salary->relationLoaded('payouts')
                ? $salary->payouts
                    ->sortBy(fn (SalaryPayout $payout) => $payout->paid_on->format('Y-m-d').sprintf('-%010d', $payout->id))
                    ->values()
                    ->map(fn (SalaryPayout $payout) => [
                        'id' => $payout->id,
                        'paidOn' => $payout->paid_on->toDateString(),
                        'amount' => (float) $payout->amount,
                        'bonus' => (float) $payout->bonus,
                        'bonusReason' => $payout->bonus_reason,
                        'paymentMethod' => $payout->payment_method,
                        'reference' => $payout->reference,
                        'proofUrl' => $payout->proofUrl(),
                        'proofName' => $payout->proof_name,
                        'paidBy' => $payout->paidBy?->name,
                    ])
                : null,
        ];
    }
}
