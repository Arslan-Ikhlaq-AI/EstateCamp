<?php

namespace App\Http\Controllers;

use App\Http\Requests\UtilityBillRequest;
use App\Http\Requests\UtilityBillsPayRequest;
use App\Models\OtherPayment;
use App\Models\Property;
use App\Models\User;
use App\Models\UtilityMeter;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The monthly electricity and water bills of the properties' meters. Each
 * meter has a row for each month; the camp boss or an admin enters the
 * amount and marks it paid, one row at a time, a property at a time or
 * every entered row at once. A paid bill is an expense of the meter's
 * property, so it comes off that property's profit (and the company's),
 * and, paid in cash, off the camp boss's handover.
 */
class UtilityBillController extends Controller
{
    /**
     * Every property's meters for one month (`?month=2026-12`, this month
     * by default, never a month ahead), each property with its rows, and
     * the properties that have no meters yet. Each row carries what the
     * meter's bill came to the month before, to guess what is left to pay.
     */
    public function index(Request $request): Response
    {
        $company = $this->currentCompany($request);
        $currentMonth = $company->localNow()->format('Y-m');
        $month = preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', (string) $request->query('month')) === 1 ? $request->query('month') : $currentMonth;
        $month = min($month, $currentMonth);
        $firstDay = CarbonImmutable::parse("{$month}-01");

        $properties = $company->properties()
            ->with(['utilityMeters' => fn ($meters) => $meters->inListOrder()])
            ->orderBy('name')
            ->get(['id', 'company_id', 'name', 'code']);
        [$withMeters, $withoutMeters] = $properties->partition(fn (Property $property) => $property->utilityMeters->isNotEmpty());
        $meters = $withMeters->flatMap->utilityMeters->values();
        $lastMonth = OtherPayment::query()
            ->whereIn('utility_meter_id', $meters->pluck('id'))
            ->whereDate('billing_month', $firstDay->subMonth())
            ->where('status', '!=', 'cancelled')
            ->pluck('amount', 'utility_meter_id');
        $rows = collect(self::rows($meters, collect([$firstDay])))
            ->map(fn (array $row) => [...$row, 'lastAmount' => $lastMonth->has($row['meter']['id']) ? (float) $lastMonth->get($row['meter']['id']) : null])
            ->groupBy('meter.property_id');

        $listed = $withMeters->map(fn (Property $property) => [
            'id' => $property->id,
            'name' => $property->name,
            'code' => $property->code,
            'rows' => $rows->get($property->id, collect())->values()->all(),
        ])->values();
        $all = $listed->flatMap(fn (array $property) => $property['rows']);
        $paid = $all->whereNotNull('bill');

        return Inertia::render('UtilityBills/Index', [
            'currency' => $company->default_currency,
            'month' => $month,
            'currentMonth' => $currentMonth,
            'today' => $company->localNow()->toDateString(),
            'properties' => $listed->all(),
            'withoutMeters' => $withoutMeters->map(fn (Property $property) => $property->only(['id', 'name', 'code']))->values()->all(),
            'summary' => [
                'meters' => $all->count(),
                'paid' => ['count' => $paid->count(), 'amount' => round((float) $paid->sum('bill.amount'), 2)],
                'toPay' => $all->count() - $paid->count(),
            ],
            'methods' => $request->user()->outgoingMethods(array_values(array_intersect(['cash', 'bank_transfer', 'cheque'], OtherPayment::METHODS))),
        ]);
    }

    /**
     * Record a meter's bill for a month as paid, from the property's
     * payments page.
     */
    public function store(UtilityBillRequest $request, Property $property): RedirectResponse
    {
        $meter = $request->meter();
        $month = $request->billingMonth();

        $bill = DB::transaction(fn () => $this->pay($meter, $month, $request->validated(), $request->validated('paid_on'), $request->user()));

        return back()->with('success', "{$bill->payment_number}: {$meter->billTitle()} for {$month->format('F Y')} was paid.");
    }

    /**
     * Record several meters' bills for one month as paid at once: one row,
     * a property's rows or every row entered.
     */
    public function payMany(UtilityBillsPayRequest $request): RedirectResponse
    {
        $month = $request->billingMonth();
        $meters = $request->meters();

        $bills = DB::transaction(fn () => collect($request->validated('bills'))->map(fn (array $input) => $this->pay(
            $meters->get($input['utility_meter_id']),
            $month,
            $input,
            $request->validated('paid_on'),
            $request->user(),
        )));

        $message = $bills->count() === 1
            ? "{$bills->first()->payment_number}: {$bills->first()->title} for {$month->format('F Y')} was paid."
            : "{$bills->count()} bills for {$month->format('F Y')} were paid, ".number_format((float) $bills->sum('amount'), 2).' in all.';

        return back()->with('success', $message);
    }

    /**
     * Undo a meter's bill paid by mistake, so the month is empty again. Once
     * settled in a cash handover it stays.
     */
    public function undo(Request $request, OtherPayment $otherPayment): RedirectResponse
    {
        $this->ensureSameCompany($request, $otherPayment);

        abort_if($otherPayment->utility_meter_id === null || $otherPayment->status === 'cancelled', 404);

        if ($otherPayment->handed_over_at !== null) {
            return back()->withErrors(['bill' => "{$otherPayment->payment_number} was already settled in a cash handover, so it stays."]);
        }

        $otherPayment->cancel();

        return back()->with('success', "{$otherPayment->payment_number} was undone; the month is to pay again.");
    }

    /**
     * Each meter's bill for each of `$months`: the bill once paid,
     * otherwise empty, for the amount to be entered and paid. Months run
     * oldest first, each with the meters in the order given. A bill undone
     * (cancelled) leaves its month empty again.
     *
     * @param  Collection<int, UtilityMeter>  $meters
     * @param  Collection<int, CarbonInterface>  $months
     * @return list<array<string, mixed>>
     */
    public static function rows(Collection $meters, Collection $months): array
    {
        if ($meters->isEmpty() || $months->isEmpty()) {
            return [];
        }

        $bills = OtherPayment::query()
            ->whereIn('utility_meter_id', $meters->pluck('id'))
            ->whereDate('billing_month', '>=', $months->first())
            ->whereDate('billing_month', '<=', $months->last())
            ->where('status', '!=', 'cancelled')
            ->with('handedOverTo:id,name')
            ->get()
            ->keyBy(fn (OtherPayment $bill) => "{$bill->utility_meter_id}:{$bill->billing_month->format('Y-m')}");

        return $months->flatMap(fn (CarbonInterface $month) => $meters->map(function (UtilityMeter $meter) use ($month, $bills) {
            $key = "{$meter->id}:{$month->format('Y-m')}";
            $bill = $bills->get($key);

            return [
                'key' => $key,
                'month' => $month->format('Y-m'),
                'meter' => [
                    'id' => $meter->id,
                    'property_id' => $meter->property_id,
                    ...$meter->only(['kind', 'meter_number', 'account_number', 'provider', 'location']),
                ],
                'bill' => $bill ? [...OtherPaymentController::details($bill), 'reading' => $bill->meter_reading, 'canUndo' => $bill->handed_over_at === null] : null,
            ];
        }))->values()->all();
    }

    /**
     * Save one meter's bill for a month as paid: an expense of the meter's
     * property.
     *
     * @param  array{amount: numeric-string|float, method: string, meter_reading?: ?string}  $input
     */
    private function pay(UtilityMeter $meter, CarbonInterface $month, array $input, string $paidOn, User $by): OtherPayment
    {
        $bill = new OtherPayment([
            'type' => $meter->kind,
            'title' => $meter->billTitle(),
            'paid_to' => $meter->provider ?: ucfirst($meter->kind),
            'amount' => $input['amount'],
            'payment_date' => $paidOn,
            'method' => $input['method'],
            'reference' => $meter->account_number,
        ]);
        $bill->forceFill([
            'company_id' => $meter->company_id,
            'property_id' => $meter->property_id,
            'payment_number' => OtherPayment::nextNumber($meter->company_id),
            'utility_meter_id' => $meter->id,
            'billing_month' => $month,
            'meter_reading' => $input['meter_reading'] ?? null,
            'status' => 'paid',
            'created_by' => $by->id,
            'paid_by' => $by->id,
        ])->save();

        return $bill;
    }
}
