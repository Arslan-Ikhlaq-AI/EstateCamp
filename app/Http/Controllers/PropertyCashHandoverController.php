<?php

namespace App\Http\Controllers;

use App\Http\Requests\CashHandoverRequest;
use App\Models\CashHandover;
use App\Models\MaintenanceJob;
use App\Models\OtherPayment;
use App\Models\Property;
use App\Models\PropertyIncome;
use App\Models\RentalPayment;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Cash collected at a property by the camp boss, handed over to the
 * company less what the camp boss paid out of it for the property's bills.
 * An admin confirms the handover from the property's payments page, and
 * from then on none of those payments counts as cash with the camp boss.
 * The admin may take less than is due: the rest stays with the camp boss
 * for the next expenses, kept on the handover, and is due next time.
 */
class PropertyCashHandoverController extends Controller
{
    /**
     * Settle the cash receipts, property income and the bills paid in cash on screen with
     * the signed-in admin now, and record what the admin received and what
     * the camp boss keeps. Those already settled, voided, unpaid or not
     * cash are left alone.
     *
     * @throws ValidationException When nothing is still to settle, the amount is more than is due, or the cash changed meanwhile.
     */
    public function store(CashHandoverRequest $request, Property $property): RedirectResponse
    {
        [$handover, $receiptCount] = DB::transaction(function () use ($request, $property): array {
            // One handover at a property at a time, so what the camp boss keeps is never counted twice.
            Property::query()->whereKey($property->id)->lockForUpdate()->first();
            $keptBefore = CashHandover::keptAt($property);

            if ($request->filled('kept_before') && round((float) $request->validated('kept_before'), 2) !== round($keptBefore, 2)) {
                throw ValidationException::withMessages(['received' => 'This cash was confirmed by someone else meanwhile. Reload the page and try again.']);
            }

            $receipts = $request->receipts($property);
            $incomes = $request->incomes($property);
            $bills = $request->bills($property);
            $others = $request->others($property);

            if ($receipts->isEmpty() && $incomes->isEmpty() && $bills->isEmpty() && $others->isEmpty() && $keptBefore === 0.0) {
                throw ValidationException::withMessages(['receipts' => 'This cash has already been confirmed.']);
            }

            $collected = round((float) $receipts->sum('amount') + (float) $incomes->sum('amount'), 2);
            $spent = round((float) $bills->sum('amount') + (float) $others->sum('amount'), 2);
            $due = round($collected - $spent + $keptBefore, 2);
            $amount = $request->filled('received') ? round((float) $request->validated('received'), 2) : abs($due);

            if ($amount > abs($due)) {
                throw ValidationException::withMessages(['received' => $due < 0
                    ? 'You can pay the camp boss at most '.self::money(abs($due)).', what the company owes them.'
                    : 'You can receive at most '.self::money($due).', the cash due.']);
            }

            $received = $due < 0 ? -$amount : $amount;
            $settled = ['handed_over_at' => now(), 'handed_over_to' => $request->user()->id];

            RentalPayment::query()->whereKey($receipts->modelKeys())->update($settled);
            PropertyIncome::query()->whereKey($incomes->modelKeys())->update($settled);
            MaintenanceJob::query()->whereKey($bills->modelKeys())->update($settled);
            OtherPayment::query()->whereKey($others->modelKeys())->update($settled);

            $handover = new CashHandover;
            $handover->forceFill([
                'company_id' => $property->company_id,
                'property_id' => $property->id,
                'collected' => $collected,
                'spent' => $spent,
                'kept_before' => $keptBefore,
                'due' => $due,
                'received' => $received,
                'kept' => round($due - $received, 2),
                'note' => $request->validated('note'),
                'received_by' => $request->user()->id,
            ])->save();

            return [$handover, $receipts->count() + $incomes->count()];
        });

        return back()->with('success', self::outcome($handover, $receiptCount));
    }

    /**
     * What the handover settled, in a sentence.
     */
    private static function outcome(CashHandover $handover, int $receiptCount): string
    {
        $due = (float) $handover->due;
        $received = abs((float) $handover->received);
        $kept = (float) $handover->kept;
        $collected = (float) $handover->collected;
        $spent = (float) $handover->spent;

        if ($due < 0) {
            return $kept === 0.0
                ? 'You paid the camp boss '.self::money($received).', what the company owed them for the bills they paid.'
                : 'You paid the camp boss '.self::money($received).'; the company still owes them '.self::money(abs($kept)).'.';
        }

        if ($kept > 0) {
            return 'Cash of '.self::money($received).' was confirmed as received; '.self::money($kept).' stays with the camp boss for the next expenses.';
        }

        if ((float) $handover->kept_before !== 0.0 || $due === 0.0) {
            return 'Cash of '.self::money($received).' was confirmed as received.';
        }

        if ($spent === 0.0) {
            return 'Cash of '.self::money($collected)." from {$receiptCount} ".str('receipt')->plural($receiptCount).' was confirmed as received.';
        }

        return 'Cash of '.self::money($received).' was confirmed as received: '.self::money($collected).' collected less '.self::money($spent).' spent on bills.';
    }

    private static function money(float $amount): string
    {
        return number_format($amount, 2);
    }
}
