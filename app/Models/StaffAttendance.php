<?php

namespace App\Models;

use App\Models\Concerns\LimitedToCamps;
use Database\Factories\StaffAttendanceFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One staff member's attendance on one day, with the times they came and
 * went. A day not marked counts as worked. Days of approved leave are marked
 * by it (see StaffLeave) as paid or unpaid leave.
 */
#[Fillable(['work_date', 'status', 'check_in', 'check_out', 'note'])]
class StaffAttendance extends Model
{
    /** @use HasFactory<StaffAttendanceFactory> */
    use HasFactory, LimitedToCamps;

    public const STATUSES = ['present', 'half_day', 'absent', 'leave', 'unpaid_leave', 'day_off'];

    /**
     * The share of a day's pay each status takes off the salary. The monthly
     * salary is fixed: only approved unpaid leave takes anything off (see
     * SalaryPayment::calculate()). Absences, half days, days off, paid leave
     * and days not marked are all paid.
     */
    public const UNPAID_SHARE = ['unpaid_leave' => 1.0];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'work_date' => 'date',
        ];
    }

    /**
     * A time as HH:MM, whether the database returns it with seconds or not.
     */
    public static function shortTime(?string $time): ?string
    {
        return $time ? substr($time, 0, 5) : null;
    }

    /**
     * The minutes from check-in to check-out, or null until both are
     * recorded. A check-out before the check-in ends a night shift the next
     * morning.
     */
    public function minutesWorked(): ?int
    {
        if (! $this->check_in || ! $this->check_out) {
            return null;
        }

        $minutesOf = fn (string $time): int => (int) substr($time, 0, 2) * 60 + (int) substr($time, 3, 2);
        $minutes = $minutesOf($this->check_out) - $minutesOf($this->check_in);

        return $minutes < 0 ? $minutes + 24 * 60 : $minutes;
    }

    /**
     * @return BelongsTo<StaffMember, $this>
     */
    public function staffMember(): BelongsTo
    {
        return $this->belongsTo(StaffMember::class);
    }

    /**
     * The approved leave that marked this day, if any.
     *
     * @return BelongsTo<StaffLeave, $this>
     */
    public function leave(): BelongsTo
    {
        return $this->belongsTo(StaffLeave::class, 'staff_leave_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function recordedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }

    /**
     * Attendance of the camps' staff.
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
