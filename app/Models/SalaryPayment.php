<?php

namespace App\Models;

use App\Models\Concerns\LimitedToCamps;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

/**
 * One staff member's salary for one month, as the payroll works it out.
 *
 * The monthly salary (basic pay plus allowances) is fixed: anyone who
 * worked any day of the month is paid all of it, even if they joined or
 * left during it and whether or not their attendance is marked. The only
 * thing taken off by itself is a day's pay for each day of approved unpaid
 * leave (a day marked unpaid leave on the attendance sheet without such
 * leave takes nothing off). Absences, half days, paid leave and days off
 * are paid. A day's pay is the monthly salary divided by the days in the
 * month. Anything else, such as overtime, an advance or a fine, is added or
 * taken off by hand. A bonus is given with a payment (see recordPayout()):
 * `bonuses` adds up the bonuses of its payouts, on top of the net pay. Until any of it is paid the salary is worked out again
 * each time the payroll is prepared; once money is paid towards it, its
 * figures are kept as they are.
 *
 * It can be paid in parts (payouts): `amount_paid` adds them up, and the
 * status is `pending` while nothing is paid, `partial` while some of the
 * net pay is still owed, and `paid` once all of it is. `paid_on`,
 * `payment_method`, `reference` and `paid_by` describe the latest payout.
 */
#[Fillable(['additions', 'deductions', 'note'])]
class SalaryPayment extends Model
{
    use LimitedToCamps;

    public const STATUSES = ['pending', 'partial', 'paid'];

    public const PAYMENT_METHODS = StaffMember::PAYMENT_METHODS;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'period' => 'date',
            'paid_on' => 'date',
            'basic_salary' => 'decimal:2',
            'allowances' => 'decimal:2',
            'gross_salary' => 'decimal:2',
            'days_in_month' => 'integer',
            'payable_days' => 'integer',
            'attendance_counts' => 'array',
            'earned_salary' => 'decimal:2',
            'absence_deduction' => 'decimal:2',
            'additions' => 'decimal:2',
            'bonuses' => 'decimal:2',
            'deductions' => 'decimal:2',
            'net_pay' => 'decimal:2',
            'amount_paid' => 'decimal:2',
        ];
    }

    /**
     * The first month the company's payroll is kept for: the month before it
     * started using the app, whose salaries it pays first, or an earlier
     * month whose payroll was prepared by hand. From then on each month's
     * payroll is worked out as it is opened.
     */
    public static function firstMonth(Company $company): CarbonImmutable
    {
        $started = CarbonImmutable::parse($company->created_at ?? now())->startOfMonth()->subMonthNoOverflow()->startOfDay();
        $earliest = $company->salaryPayments()->min('period');

        return $earliest ? CarbonImmutable::parse($earliest)->startOfMonth()->min($started) : $started;
    }

    /**
     * Prepare the company's payroll for the month `$month` falls in: a salary
     * for everyone employed on any day of it who has pay due, such as
     * someone on unpaid leave for most of the month who worked a few days.
     * Nobody is listed with nothing due (no salary, or unpaid leave the
     * whole month). Salaries nothing was paid towards are worked out again
     * from today's salary and unpaid leave, keeping their bonuses,
     * deductions and notes; those paid in part or in full are left as they
     * are. Unpaid salaries of anyone no longer employed in the month are
     * removed.
     *
     * Returns how many salaries the month has.
     */
    public static function prepareMonth(Company $company, CarbonInterface $month): int
    {
        $start = CarbonImmutable::parse($month)->startOfMonth();
        $end = $start->endOfMonth()->startOfDay();

        return DB::transaction(function () use ($company, $start, $end) {
            $staff = $company->staffMembers()->employedBetween($start, $end)->get();
            $payments = $company->salaryPayments()->whereDate('period', $start)->get()->keyBy('staff_member_id');

            $payments
                ->filter(fn (SalaryPayment $payment) => ! $payment->hasPayments() && ! $staff->contains('id', $payment->staff_member_id))
                ->each(fn (SalaryPayment $payment) => $payment->delete());

            foreach ($staff as $member) {
                $payment = $payments->get($member->id) ?? (new SalaryPayment)->forceFill([
                    'company_id' => $company->id,
                    'staff_member_id' => $member->id,
                    'period' => $start,
                ]);

                if ($payment->hasPayments()) {
                    continue;
                }

                $payment->calculate($member);

                // A deduction someone entered by hand explains a salary of nothing, so it stays.
                if ((float) $payment->net_pay <= 0 && (float) $payment->deductions <= 0) {
                    if ($payment->exists) {
                        $payment->delete();
                    }

                    continue;
                }

                $payment->save();
            }

            return $company->salaryPayments()->whereDate('period', $start)->count();
        });
    }

    /**
     * Work out `$member`'s pay for this salary's month: their full monthly
     * salary, less a day's pay for each day of approved unpaid leave while
     * they were employed. With unpaid leave on every one of those days,
     * nothing is due.
     */
    public function calculate(StaffMember $member): void
    {
        $start = CarbonImmutable::parse($this->period)->startOfMonth();
        $end = $start->endOfMonth()->startOfDay();
        $from = CarbonImmutable::parse($member->joined_on)->max($start);
        $to = $member->left_on ? CarbonImmutable::parse($member->left_on)->min($end) : $end;
        $daysInMonth = $start->daysInMonth;
        $payableDays = (int) $from->diffInDays($to) + 1;
        $gross = $member->grossSalary();
        $dailyRate = $gross / $daysInMonth;

        $approvedUnpaidLeave = DB::table('staff_leaves')->select('id')->where('status', 'approved')->where('is_paid', false);
        $marked = $member->attendances()
            ->whereDate('work_date', '>=', $from)
            ->whereDate('work_date', '<=', $to)
            ->where(fn (Builder $query) => $query->where('status', '!=', 'unpaid_leave')->orWhereIn('staff_leave_id', $approvedUnpaidLeave))
            ->toBase()
            ->groupBy('status')
            ->selectRaw('status, count(*) as aggregate')
            ->pluck('aggregate', 'status');
        $counts = collect(StaffAttendance::STATUSES)->mapWithKeys(fn (string $status) => [$status => (int) ($marked[$status] ?? 0)]);
        $unpaidDays = collect(StaffAttendance::UNPAID_SHARE)->sum(fn (float $share, string $status) => $share * $counts[$status]);
        $unpaidPay = $unpaidDays >= $payableDays ? $gross : min($gross, round($dailyRate * $unpaidDays, 2));

        $this->forceFill([
            'basic_salary' => $member->basic_salary,
            'allowances' => $member->allowances(),
            'gross_salary' => $gross,
            'days_in_month' => $daysInMonth,
            'payable_days' => $payableDays,
            'attendance_counts' => $counts->all(),
            'earned_salary' => $gross,
            'absence_deduction' => $unpaidPay,
            'additions' => $this->additions ?? 0,
            // Bonuses come with payments, and a salary worked out again has none.
            'bonuses' => 0,
            'deductions' => $this->deductions ?? 0,
            'amount_paid' => 0,
            'status' => 'pending',
        ]);
        $this->refreshNetPay();
    }

    /**
     * Pay earned, less unpaid leave and deductions, plus additions and bonuses; never below zero.
     */
    public function refreshNetPay(): void
    {
        $this->net_pay = max(0, round((float) $this->earned_salary - (float) $this->absence_deduction + (float) $this->additions + (float) $this->bonuses - (float) $this->deductions, 2));
    }

    /**
     * Status from what was paid against the net pay: nothing yet, part of it, or all of it.
     */
    public function refreshStatus(): void
    {
        $paid = (float) $this->amount_paid;

        $this->status = match (true) {
            $paid <= 0 => 'pending',
            $paid >= (float) $this->net_pay => 'paid',
            default => 'partial',
        };
    }

    /**
     * What is still owed: the net pay less what was paid, never below zero.
     */
    public function remaining(): float
    {
        return max(0, round((float) $this->net_pay - (float) $this->amount_paid, 2));
    }

    /**
     * Record money paid towards the salary on `$on`, by `$method`, with an
     * optional proof file (see SalaryPayout::storeProof()). Paying what is
     * left makes it paid; less makes it partly paid.
     *
     * A `$bonus` given with it, for `$bonusReason`, is paid on top of
     * `$amount` in the same payout and added to the net pay, so it never
     * leaves anything to pay. With an amount of nothing, the payout is the
     * bonus alone, such as one given after the salary was paid in full.
     *
     * @param  array{path: string, name: string}|null  $proof
     */
    public function recordPayout(CarbonInterface $on, float $amount, ?string $method, ?string $reference = null, ?array $proof = null, ?User $by = null, float $bonus = 0, ?string $bonusReason = null): SalaryPayout
    {
        return DB::transaction(function () use ($on, $amount, $method, $reference, $proof, $by, $bonus, $bonusReason) {
            $bonus = max(0, round($bonus, 2));
            $payout = (new SalaryPayout)->forceFill([
                'company_id' => $this->company_id,
                'salary_payment_id' => $this->id,
                'paid_on' => $on,
                'amount' => round($amount + $bonus, 2),
                'bonus' => $bonus,
                'bonus_reason' => $bonus > 0 && filled($bonusReason) ? trim($bonusReason) : null,
                'payment_method' => $method,
                'reference' => filled($reference) ? trim($reference) : null,
                'proof_path' => $proof['path'] ?? null,
                'proof_name' => $proof['name'] ?? null,
                'paid_by' => $by?->id,
            ]);
            $payout->save();
            $this->syncPayouts();

            return $payout;
        });
    }

    /**
     * Add up the payouts again: the amount paid, the bonuses and the net pay
     * with them, the status, and the latest payout's day, method, reference
     * and who recorded it.
     */
    public function syncPayouts(): void
    {
        $latest = $this->payouts()->latest('paid_on')->latest('id')->first();

        $this->forceFill([
            'amount_paid' => round((float) $this->payouts()->sum('amount'), 2),
            'bonuses' => round((float) $this->payouts()->sum('bonus'), 2),
            'paid_on' => $latest?->paid_on,
            'payment_method' => $latest?->payment_method,
            'reference' => $latest?->reference,
            'paid_by' => $latest?->paid_by,
        ]);
        $this->refreshNetPay();
        $this->refreshStatus();
        $this->save();
        $this->unsetRelation('payouts');
    }

    /**
     * Take back a bonus given by mistake with `$payout`: the payout keeps
     * only the salary paid with it, or goes (with its proof, when nothing
     * else uses it) when it was the bonus alone. The net pay drops by the
     * bonus, so what is left to pay of the salary stays the same.
     */
    public function removeBonus(SalaryPayout $payout): void
    {
        $proof = $payout->proof_path;

        DB::transaction(function () use ($payout) {
            if ((float) $payout->amount - (float) $payout->bonus <= 0) {
                $payout->delete();
            } else {
                $payout->forceFill(['amount' => round((float) $payout->amount - (float) $payout->bonus, 2), 'bonus' => 0, 'bonus_reason' => null])->save();
            }

            $this->syncPayouts();
        });

        SalaryPayout::removeUnusedProofs([$proof]);
    }

    /**
     * Undo the payments recorded by mistake, with any bonuses given with
     * them, so the salary is unpaid and can be changed and worked out again.
     */
    public function markUnpaid(): void
    {
        $proofs = $this->payouts()->pluck('proof_path');

        DB::transaction(function () {
            $this->payouts()->delete();
            $this->syncPayouts();
        });

        SalaryPayout::removeUnusedProofs($proofs);
    }

    public function isPaid(): bool
    {
        return $this->status === 'paid';
    }

    /**
     * Whether money was paid towards it, in part or in full, which keeps its figures as they are.
     */
    public function hasPayments(): bool
    {
        return $this->exists && $this->status !== 'pending';
    }

    /**
     * Money paid towards the salary.
     *
     * @return HasMany<SalaryPayout, $this>
     */
    public function payouts(): HasMany
    {
        return $this->hasMany(SalaryPayout::class);
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * @return BelongsTo<StaffMember, $this>
     */
    public function staffMember(): BelongsTo
    {
        return $this->belongsTo(StaffMember::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function paidBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'paid_by');
    }

    /**
     * Salaries of the camps' staff.
     *
     * @param  Builder<static>  $query
     * @param  list<int>  $propertyIds
     */
    public function limitToCamps(Builder $query, array $propertyIds): void
    {
        $query->whereHas('staffMember');
    }

    /**
     * Of someone working at the camps.
     *
     * @param  list<int>  $propertyIds
     */
    public function isAtCamps(array $propertyIds): bool
    {
        return $this->staffMember()->exists();
    }
}
