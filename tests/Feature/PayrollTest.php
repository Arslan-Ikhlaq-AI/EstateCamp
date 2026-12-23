<?php

use App\Models\Company;
use App\Models\SalaryPayment;
use App\Models\SalaryPayout;
use App\Models\StaffAttendance;
use App\Models\StaffLeave;
use App\Models\StaffMember;
use App\Models\User;
use Carbon\CarbonImmutable;
use Database\Seeders\PortfolioSeeder;
use Database\Seeders\PropertySeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 10, 22)->setTime(10, 0));
    $this->seed(PortfolioSeeder::class);

    $this->admin = User::where('email', 'omar.rahman@horizonfm.test')->sole();
    $this->company = Company::findOrFail($this->admin->company_id);
    $this->property = $this->company->properties()->where('code', PropertySeeder::AL_QUOZ)->sole();
});

/**
 * Mark `$member` with `$status` on each of `$days`, for `$leave` when they are on one.
 *
 * @param  list<string>  $days
 */
function markAttendance(StaffMember $member, string $status, array $days, ?StaffLeave $leave = null): void
{
    foreach ($days as $day) {
        StaffAttendance::factory()->for($member)->create(['company_id' => $member->company_id, 'work_date' => $day, 'status' => $status, 'staff_leave_id' => $leave?->id]);
    }
}

/**
 * Put `$member` on approved unpaid leave on each of `$days`, in order.
 *
 * @param  list<string>  $days
 */
function markUnpaidLeave(StaffMember $member, array $days): void
{
    $leave = StaffLeave::factory()->for($member)->approved(isPaid: false)->create(['company_id' => $member->company_id, 'starts_on' => $days[0], 'ends_on' => end($days)]);
    markAttendance($member, 'unpaid_leave', $days, $leave);
}

test('saves a day\'s attendance sheet, replacing what was marked before', function () {
    $member = StaffMember::factory()->atProperty($this->property)->create(['joined_on' => '2026-01-01']);
    $newcomer = StaffMember::factory()->atProperty($this->property)->create(['joined_on' => '2026-10-21']);
    $stranger = StaffMember::factory()->create();
    $sheet = fn (StaffMember $person, array $entry = []) => ['work_date' => '2026-10-20', 'entries' => [['staff_member_id' => $person->id, 'status' => 'present', ...$entry]]];

    $this->actingAs($this->admin)
        ->post(route('attendance.store'), $sheet($member, ['check_in' => '19:00', 'check_out' => '07:00']))
        ->assertSessionHasNoErrors();

    $this->actingAs($this->admin)
        ->post(route('attendance.store'), $sheet($member, ['status' => 'absent', 'note' => 'No call, no show']))
        ->assertSessionHasNoErrors();

    $attendance = StaffAttendance::sole();

    expect($attendance->status)->toBe('absent')
        ->and($attendance->check_in)->toBeNull()
        ->and($attendance->note)->toBe('No call, no show')
        ->and($attendance->recorded_by)->toBe($this->admin->id);

    $this->actingAs($this->admin)->post(route('attendance.store'), [...$sheet($member), 'work_date' => '2026-10-23'])->assertSessionHasErrors('work_date');
    $this->actingAs($this->admin)->post(route('attendance.store'), $sheet($newcomer))->assertSessionHasErrors('entries.0.staff_member_id');
    $this->actingAs($this->admin)->post(route('attendance.store'), $sheet($stranger))->assertSessionHasErrors('entries.0.staff_member_id');
    $this->actingAs($this->admin)->post(route('attendance.store'), $sheet($member, ['status' => 'sleeping']))->assertSessionHasErrors('entries.0.status');

    $this->actingAs($this->admin)
        ->get(route('attendance.index', ['date' => '2026-10-20', 'workplace' => "property:{$this->property->id}"]))
        ->assertInertia(fn (Assert $page) => $page
            ->component('Staff/Attendance')
            ->has('sheet', 1)
            ->where('sheet.0.id', $member->id)
            ->where('sheet.0.attendance.status', 'absent')
        );

    $this->actingAs($this->admin)
        ->get(route('attendance.index', ['view' => 'month', 'month' => '2026-10']))
        ->assertInertia(fn (Assert $page) => $page
            ->where('register.days', 31)
            ->has('register.rows', 2)
            ->where('register.rows', function ($rows) use ($member) {
                $row = collect($rows)->firstWhere('id', $member->id);

                return $row['marks'][20] === 'absent' && $row['counts']['absent'] === 1;
            })
        );
});

test('pays everyone who worked in the month their full salary, less approved unpaid leave only', function () {
    // September 2026 has 30 days, so a salary of 3,000 is 100 a day.
    $full = StaffMember::factory()->atProperty($this->property)->create(['full_name' => 'Full month', 'joined_on' => '2025-01-01', 'basic_salary' => 2500, 'transport_allowance' => 500]);
    $joiner = StaffMember::factory()->atProperty($this->property)->create(['full_name' => 'Joined mid-month', 'joined_on' => '2026-09-11', 'basic_salary' => 3000]);
    $leaver = StaffMember::factory()->for($this->company)->left('2026-09-10')->create(['full_name' => 'Left mid-month', 'joined_on' => '2025-01-01', 'basic_salary' => 3000]);
    $mostlyAway = StaffMember::factory()->atProperty($this->property)->create(['full_name' => 'Worked three days', 'joined_on' => '2025-01-01', 'basic_salary' => 3000]);
    $awayAllMonth = StaffMember::factory()->atProperty($this->property)->create(['full_name' => 'Away all month', 'joined_on' => '2025-01-01', 'basic_salary' => 3000]);
    StaffMember::factory()->atProperty($this->property)->create(['full_name' => 'No salary set', 'joined_on' => '2025-01-01', 'basic_salary' => 0]);
    StaffMember::factory()->for($this->company)->left('2026-08-31')->create(['full_name' => 'Left before']);
    StaffMember::factory()->create(['full_name' => 'Another company']);

    markUnpaidLeave($mostlyAway, array_map(fn (int $day) => sprintf('2026-09-%02d', $day), range(4, 30)));
    markUnpaidLeave($awayAllMonth, array_map(fn (int $day) => sprintf('2026-09-%02d', $day), range(1, 30)));
    // Marked on the sheet without an approved leave, so nothing is taken off.
    markAttendance($joiner, 'unpaid_leave', ['2026-09-15']);

    markAttendance($full, 'absent', ['2026-09-03', '2026-09-17']);
    markAttendance($full, 'half_day', ['2026-09-08']);
    markAttendance($full, 'leave', ['2026-09-09']);
    markAttendance($full, 'day_off', ['2026-09-04']);
    // Outside the month, so not counted.
    markAttendance($full, 'absent', ['2026-10-01']);

    $this->actingAs($this->admin)
        ->post(route('payroll.store'), ['month' => '2026-09'])
        ->assertSessionHasNoErrors()
        ->assertRedirect(route('payroll.index', ['month' => '2026-09']));

    $salary = fn (StaffMember $member) => SalaryPayment::where('staff_member_id', $member->id)->sole();

    // Nobody is listed with nothing due: the one away all month and the one with no salary.
    expect(SalaryPayment::count())->toBe(4)
        ->and($salary($full)->only(['payable_days', 'days_in_month', 'status']))->toBe(['payable_days' => 30, 'days_in_month' => 30, 'status' => 'pending'])
        ->and((float) $salary($full)->earned_salary)->toBe(3000.0)
        ->and((float) $salary($full)->absence_deduction)->toBe(0.0)
        ->and((float) $salary($full)->net_pay)->toBe(3000.0)
        ->and($salary($full)->attendance_counts)->toMatchArray(['absent' => 2, 'half_day' => 1, 'leave' => 1, 'day_off' => 1])
        ->and($salary($joiner)->payable_days)->toBe(20)
        ->and((float) $salary($joiner)->net_pay)->toBe(3000.0)
        ->and($salary($leaver)->payable_days)->toBe(10)
        ->and((float) $salary($leaver)->net_pay)->toBe(3000.0)
        ->and((float) $salary($mostlyAway)->absence_deduction)->toBe(2700.0)
        ->and((float) $salary($mostlyAway)->net_pay)->toBe(300.0);

    $this->actingAs($this->admin)
        ->get(route('payroll.index', ['month' => '2026-09']))
        ->assertInertia(fn (Assert $page) => $page
            ->component('Staff/Payroll')
            ->has('salaries', 4)
            ->where('summary.net', 9300)
            ->where('summary.paid', ['count' => 0, 'amount' => 0])
            ->where('summary.remaining', ['count' => 4, 'amount' => 9300])
            ->where('summary.statuses', ['pending' => 4, 'partial' => 0, 'paid' => 0])
            ->where('nothingDue', [['id' => $awayAllMonth->id, 'name' => 'Away all month'], ['id' => StaffMember::where('full_name', 'No salary set')->value('id'), 'name' => 'No salary set']])
            ->where('canPrepare', false)
        );
});

test('opening a month works it out again, keeping additions and salaries paid in part or in full', function () {
    $full = StaffMember::factory()->atProperty($this->property)->create(['joined_on' => '2025-01-01', 'basic_salary' => 3000]);
    $paid = StaffMember::factory()->atProperty($this->property)->create(['joined_on' => '2025-01-01', 'basic_salary' => 3000, 'salary_payment_method' => 'cash']);
    $partly = StaffMember::factory()->atProperty($this->property)->create(['joined_on' => '2025-01-01', 'basic_salary' => 3000]);

    $this->actingAs($this->admin)->post(route('payroll.store'), ['month' => '2026-09'])->assertSessionHasNoErrors();

    $fullSalary = SalaryPayment::where('staff_member_id', $full->id)->sole();
    $paidSalary = SalaryPayment::where('staff_member_id', $paid->id)->sole();
    $partlySalary = SalaryPayment::where('staff_member_id', $partly->id)->sole();

    $this->actingAs($this->admin)
        ->put(route('payroll.update', $fullSalary), ['additions' => 300, 'deductions' => 5000])
        ->assertSessionHasErrors('deductions');

    $this->actingAs($this->admin)
        ->put(route('payroll.update', $fullSalary), ['additions' => 300, 'deductions' => 100, 'note' => 'Overtime, less advance'])
        ->assertSessionHasNoErrors();

    $this->actingAs($this->admin)
        ->post(route('payroll.pay', $paidSalary), ['paid_on' => '2026-10-01', 'amount' => 3000])
        ->assertSessionHasNoErrors();

    $this->actingAs($this->admin)
        ->post(route('payroll.pay', $partlySalary), ['paid_on' => '2026-10-01', 'amount' => 1000, 'payment_method' => 'cash'])
        ->assertSessionHasNoErrors();

    expect((float) $fullSalary->refresh()->net_pay)->toBe(3200.0)
        ->and($paidSalary->refresh()->isPaid())->toBeTrue()
        ->and($paidSalary->payment_method)->toBe('cash')
        ->and($paidSalary->paid_by)->toBe($this->admin->id)
        ->and($partlySalary->refresh()->status)->toBe('partial');

    foreach ([$full, $paid, $partly] as $member) {
        markUnpaidLeave($member, ['2026-09-14']);
    }

    $paid->update(['basic_salary' => 9000]);
    $newcomer = StaffMember::factory()->atProperty($this->property)->create(['joined_on' => '2026-09-21', 'basic_salary' => 3000]);

    // Opening the month is enough: nobody has to prepare it again.
    $this->actingAs($this->admin)
        ->get(route('payroll.index', ['month' => '2026-09']))
        ->assertInertia(fn (Assert $page) => $page->has('salaries', 4)->where('nothingDue', []));

    expect((float) $fullSalary->refresh()->net_pay)->toBe(3100.0)
        ->and((float) $fullSalary->additions)->toBe(300.0)
        ->and($fullSalary->note)->toBe('Overtime, less advance')
        ->and((float) $paidSalary->refresh()->net_pay)->toBe(3000.0)
        ->and((float) $partlySalary->refresh()->net_pay)->toBe(3000.0)
        ->and((float) SalaryPayment::where('staff_member_id', $newcomer->id)->sole()->net_pay)->toBe(3000.0);

    $this->actingAs($this->admin)->put(route('payroll.update', $paidSalary), ['additions' => 50])->assertSessionHasErrors('salary');
    $this->actingAs($this->admin)->post(route('payroll.pay', $paidSalary), ['paid_on' => '2026-10-02', 'amount' => 10])->assertSessionHasErrors('salary');
});

test('pays a salary in parts with an optional proof, then marks it unpaid again', function () {
    Storage::fake(SalaryPayout::PROOF_DISK);
    $member = StaffMember::factory()->atProperty($this->property)->create(['full_name' => 'Ravi Kumar', 'joined_on' => '2025-01-01', 'basic_salary' => 3000]);
    $this->actingAs($this->admin)->post(route('payroll.store'), ['month' => '2026-09'])->assertSessionHasNoErrors();
    $salary = SalaryPayment::where('staff_member_id', $member->id)->sole();
    $pay = fn (array $input) => $this->actingAs($this->admin)->post(route('payroll.pay', $salary), ['paid_on' => '2026-10-01', 'payment_method' => 'bank_transfer', ...$input]);

    $pay([])->assertSessionHasErrors('amount');
    $pay(['amount' => 3000.01])->assertSessionHasErrors('amount');
    $pay(['amount' => 1000, 'proof' => UploadedFile::fake()->create('salary.zip', 10)])->assertSessionHasErrors('proof');

    $pay(['amount' => 1000, 'reference' => 'TRX-1', 'proof' => UploadedFile::fake()->image('transfer.jpg')])
        ->assertSessionHasNoErrors()
        ->assertSessionHas('success', '1,000.00 paid towards Ravi Kumar\'s salary. 2,000.00 is still to pay.');

    $first = SalaryPayout::sole();

    expect($salary->refresh()->only(['status', 'reference']))->toBe(['status' => 'partial', 'reference' => 'TRX-1'])
        ->and((float) $salary->amount_paid)->toBe(1000.0)
        ->and($salary->remaining())->toBe(2000.0)
        ->and($first->proof_name)->toBe('transfer.jpg');
    Storage::disk(SalaryPayout::PROOF_DISK)->assertExists($first->proof_path);

    // Partly paid, it can still take a bonus, but not drop below what was paid.
    $this->actingAs($this->admin)->put(route('payroll.update', $salary), ['deductions' => 2500])->assertSessionHasErrors('deductions');
    $this->actingAs($this->admin)->put(route('payroll.update', $salary), ['additions' => 200])->assertSessionHasNoErrors();

    // The proof is optional.
    $pay(['amount' => 2200, 'paid_on' => '2026-10-05', 'payment_method' => 'cash'])->assertSessionHasNoErrors();

    expect($salary->refresh()->status)->toBe('paid')
        ->and((float) $salary->amount_paid)->toBe(3200.0)
        ->and($salary->paid_on->toDateString())->toBe('2026-10-05')
        ->and($salary->payment_method)->toBe('cash');

    $this->actingAs($this->admin)
        ->get(route('payroll.index', ['month' => '2026-09']))
        ->assertInertia(fn (Assert $page) => $page
            ->where('summary.paid', ['count' => 1, 'amount' => 3200])
            ->where('summary.remaining', ['count' => 0, 'amount' => 0])
            ->has('salaries.0.payouts', 2)
            ->where('salaries.0.payouts.0.amount', 1000)
            ->where('salaries.0.payouts.0.proofUrl', route('payroll.proof', [$salary, $first]))
            ->where('salaries.0.payouts.1.proofUrl', null)
        );

    $this->actingAs($this->admin)->get(route('payroll.proof', [$salary, $first]))->assertOk();

    // Each payment goes out of the cash flow on its own day.
    $this->actingAs($this->admin)
        ->get(route('payments.overview', ['period' => '2026-10']))
        ->assertInertia(fn (Assert $page) => $page->where('totals.salary', ['count' => 2, 'amount' => 3200]));

    $this->actingAs($this->admin)->post(route('payroll.unpay', $salary))->assertSessionHasNoErrors();

    expect($salary->refresh()->status)->toBe('pending')
        ->and((float) $salary->amount_paid)->toBe(0.0)
        ->and($salary->paid_on)->toBeNull()
        ->and(SalaryPayout::count())->toBe(0);
    Storage::disk(SalaryPayout::PROOF_DISK)->assertMissing($first->proof_path);

    $this->actingAs($this->admin)->post(route('payroll.unpay', $salary))->assertSessionHasErrors('salary');
});

test('gives a bonus with a payment or on its own, and takes it back again', function () {
    $member = StaffMember::factory()->atProperty($this->property)->create(['full_name' => 'Ravi Kumar', 'joined_on' => '2025-01-01', 'basic_salary' => 3000]);
    $this->actingAs($this->admin)->post(route('payroll.store'), ['month' => '2026-09'])->assertSessionHasNoErrors();
    $salary = SalaryPayment::where('staff_member_id', $member->id)->sole();
    $pay = fn (array $input) => $this->actingAs($this->admin)->post(route('payroll.pay', $salary), ['paid_on' => '2026-10-01', 'payment_method' => 'cash', ...$input]);

    $pay(['amount' => 3000, 'bonus' => 500])->assertSessionHasErrors('bonus_reason');
    $pay(['amount' => 0, 'bonus' => 0])->assertSessionHasErrors('amount');

    $pay(['amount' => 3000, 'bonus' => 500, 'bonus_reason' => 'Eid bonus'])
        ->assertSessionHasNoErrors()
        ->assertSessionHas('success', 'Ravi Kumar\'s salary is paid in full. A bonus of 500.00 was given with it.');

    $withSalary = SalaryPayout::sole();

    expect($salary->refresh()->status)->toBe('paid')
        ->and((float) $salary->bonuses)->toBe(500.0)
        ->and((float) $salary->net_pay)->toBe(3500.0)
        ->and((float) $salary->amount_paid)->toBe(3500.0)
        ->and((float) $withSalary->amount)->toBe(3500.0)
        ->and($withSalary->bonus_reason)->toBe('Eid bonus');

    // Paid in full, it takes a bonus alone, but no more salary.
    $pay(['amount' => 100])->assertSessionHasErrors('salary');
    $pay(['amount' => 0, 'bonus' => 250, 'bonus_reason' => 'Good work'])->assertSessionHasNoErrors();

    $alone = SalaryPayout::latest('id')->first();

    expect($salary->refresh()->status)->toBe('paid')
        ->and((float) $salary->bonuses)->toBe(750.0)
        ->and((float) $salary->net_pay)->toBe(3750.0);

    // The bonus goes out of the cash flow with the salary.
    $this->actingAs($this->admin)
        ->get(route('payments.overview', ['period' => '2026-10']))
        ->assertInertia(fn (Assert $page) => $page->where('totals.salary', ['count' => 2, 'amount' => 3750]));

    $this->actingAs($this->admin)
        ->get(route('payroll.index', ['month' => '2026-09']))
        ->assertInertia(fn (Assert $page) => $page
            ->where('summary.bonuses', 750)
            ->where('salaries.0.payouts.0.bonus', 500)
            ->where('salaries.0.payouts.0.bonusReason', 'Eid bonus')
        );

    // Taking back a bonus paid with the salary keeps the salary paid; a bonus paid alone goes with its payment.
    $this->actingAs($this->admin)->delete(route('payroll.bonus.destroy', [$salary, $withSalary]))->assertSessionHasNoErrors();
    $this->actingAs($this->admin)->delete(route('payroll.bonus.destroy', [$salary, $alone]))->assertSessionHasNoErrors();
    $this->actingAs($this->admin)->delete(route('payroll.bonus.destroy', [$salary, $withSalary]))->assertSessionHasErrors('salary');

    expect($salary->refresh()->status)->toBe('paid')
        ->and((float) $salary->bonuses)->toBe(0.0)
        ->and((float) $salary->net_pay)->toBe(3000.0)
        ->and((float) $salary->amount_paid)->toBe(3000.0)
        ->and(SalaryPayout::sole()->only(['id', 'bonus_reason']))->toBe(['id' => $withSalary->id, 'bonus_reason' => null]);

    // Marking it unpaid takes any bonus with the payments.
    $pay(['amount' => 0, 'bonus' => 100, 'bonus_reason' => 'Year end'])->assertSessionHasNoErrors();
    $this->actingAs($this->admin)->post(route('payroll.unpay', $salary))->assertSessionHasNoErrors();

    expect($salary->refresh()->status)->toBe('pending')
        ->and((float) $salary->bonuses)->toBe(0.0)
        ->and((float) $salary->net_pay)->toBe(3000.0);
});

test('pays what is left of every salary in a month at once, with one proof for all', function () {
    Storage::fake(SalaryPayout::PROOF_DISK);
    $partly = StaffMember::factory()->atProperty($this->property)->create(['joined_on' => '2025-01-01', 'basic_salary' => 3000]);
    $unpaid = StaffMember::factory()->atProperty($this->property)->create(['joined_on' => '2025-01-01', 'basic_salary' => 2000, 'salary_payment_method' => 'cash']);
    $this->actingAs($this->admin)->post(route('payroll.store'), ['month' => '2026-09'])->assertSessionHasNoErrors();
    $partlySalary = SalaryPayment::where('staff_member_id', $partly->id)->sole();
    $unpaidSalary = SalaryPayment::where('staff_member_id', $unpaid->id)->sole();

    $partlySalary->recordPayout(CarbonImmutable::parse('2026-09-15'), 500, 'cash', by: $this->admin);

    $this->actingAs($this->admin)
        ->post(route('payroll.pay-all'), ['month' => '2026-09', 'paid_on' => '2026-10-02', 'reference' => 'WPS-202609', 'proof' => UploadedFile::fake()->create('wps.pdf', 50, 'application/pdf')])
        ->assertSessionHasNoErrors()
        ->assertSessionHas('success', '2 salaries for September 2026 paid in full, 4,500.00 in total.');

    $batch = SalaryPayout::whereDate('paid_on', '2026-10-02')->get();

    expect($partlySalary->refresh()->status)->toBe('paid')
        ->and($unpaidSalary->refresh()->status)->toBe('paid')
        ->and($batch->pluck('amount', 'salary_payment_id')->map(fn ($amount) => (float) $amount)->all())->toBe([$partlySalary->id => 2500.0, $unpaidSalary->id => 2000.0])
        ->and($unpaidSalary->payment_method)->toBe('cash')
        ->and($batch->pluck('proof_path')->unique())->toHaveCount(1);

    // The proof shared by the month stays until no payment uses it.
    $partlySalary->markUnpaid();
    Storage::disk(SalaryPayout::PROOF_DISK)->assertExists($batch->first()->proof_path);
    $unpaidSalary->markUnpaid();
    Storage::disk(SalaryPayout::PROOF_DISK)->assertMissing($batch->first()->proof_path);

    $this->actingAs($this->admin)->post(route('payroll.pay-all'), ['month' => '2026-09', 'paid_on' => '2026-10-02'])->assertSessionHasNoErrors();
    $this->actingAs($this->admin)->post(route('payroll.pay-all'), ['month' => '2026-09', 'paid_on' => '2026-10-02'])->assertSessionHasErrors('salary');
});

test('works a month out as it opens from the payroll\'s first month on, and earlier ones only when asked', function () {
    // The company started using the app in October 2026, so September's salaries are the first it pays.
    $member = StaffMember::factory()->atProperty($this->property)->create(['joined_on' => '2025-01-01', 'basic_salary' => 3000]);

    $this->actingAs($this->admin)
        ->get(route('payroll.index'))
        ->assertInertia(fn (Assert $page) => $page->where('month', '2026-09')->has('salaries', 1)->where('salaries.0.staff.id', $member->id)->where('canPrepare', false));

    $this->actingAs($this->admin)
        ->get(route('payroll.index', ['month' => '2026-08']))
        ->assertInertia(fn (Assert $page) => $page->has('salaries', 0)->where('canPrepare', true)->where('nothingDue', []));

    expect(SalaryPayment::whereDate('period', '2026-08-01')->exists())->toBeFalse();

    $this->actingAs($this->admin)->post(route('payroll.store'), ['month' => '2026-08'])->assertSessionHasNoErrors();

    // Preparing August makes it the first month; September still opens worked out.
    $this->actingAs($this->admin)
        ->get(route('payroll.index', ['month' => '2026-09']))
        ->assertInertia(fn (Assert $page) => $page->has('salaries', 1)->where('canPrepare', false));
});

test('a payroll cannot be prepared for a month still to come, nor another company\'s salary touched', function () {
    $this->actingAs($this->admin)->post(route('payroll.store'), ['month' => '2026-11'])->assertSessionHasErrors('month');
    $this->actingAs($this->admin)->post(route('payroll.store'), ['month' => 'September'])->assertSessionHasErrors('month');

    $stranger = StaffMember::factory()->create(['joined_on' => '2025-01-01']);
    SalaryPayment::prepareMonth($stranger->company, now()->subMonth());
    $salary = SalaryPayment::sole();

    $this->actingAs($this->admin)->put(route('payroll.update', $salary), ['additions' => 100])->assertNotFound();
    $this->actingAs($this->admin)->post(route('payroll.pay', $salary), ['paid_on' => '2026-10-01', 'amount' => 100])->assertNotFound();
    $this->actingAs($this->admin)->post(route('payroll.unpay', $salary))->assertNotFound();
    $payout = $salary->recordPayout(now(), 100, 'cash');
    $this->actingAs($this->admin)->get(route('payroll.proof', [$salary, $payout]))->assertNotFound();

    $this->actingAs($this->admin)
        ->get(route('payroll.index', ['month' => '2026-09']))
        ->assertInertia(fn (Assert $page) => $page->has('salaries', 0));
});
