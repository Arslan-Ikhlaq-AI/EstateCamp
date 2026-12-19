<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\FiltersRentReports;
use App\Http\Controllers\Concerns\ReadsCashFlow;
use App\Models\Company;
use App\Models\Property;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Rent as it was paid: every rent payment on the day the money moved, for
 * its whole amount. Rent paid in January for six months is all in January,
 * and nothing shows until the next payment. The rent collection report
 * (`in`) lists what tenants paid, on contracts and short-term rentals; the
 * other (`out`) lists what landlords were paid.
 *
 * It reads the same ledger as the payments overview, so cheques count once
 * they clear and bank payments once they are found in the account. The
 * standard rent report spreads the same rent over the months it is for.
 */
class RentCollectionReportController extends Controller
{
    use FiltersRentReports, ReadsCashFlow;

    /**
     * Which kind of agreement each kind of rent payment is on.
     */
    private const LEDGER_KINDS = [
        'client_payment' => 'contract',
        'rental_payment' => 'short_term',
        'landlord_rent' => 'head_lease',
    ];

    public function index(Request $request, string $flow): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Reports/RentCollection', ['company' => null, 'flow' => $flow]);
        }

        $properties = $this->reportProperties($company);
        $period = $this->periodFilter($request, 'this_month');
        $filters = $this->rentFilters($request, $flow, $properties, $period);
        $page = $this->payments($company, $flow, $filters, $period)->paginate($filters['perPage'])->withQueryString();

        return Inertia::render('Reports/RentCollection', [
            ...$this->rentReportProps($request, $company, $flow, $properties, $period, $filters),
            'totals' => $this->totals($this->payments($company, $flow, $filters, $period), $flow),
            'payments' => $page->setCollection($this->rows($company, $page->getCollection(), $properties, $filters)),
        ]);
    }

    /**
     * Every payment the filters leave, for the browser to make into a PDF
     * or a spreadsheet in the user's language.
     */
    public function download(Request $request, string $flow): JsonResponse
    {
        $company = Company::findOrFail($request->user()->company_id);
        $properties = $this->reportProperties($company);
        $period = $this->periodFilter($request, 'this_month');
        $filters = $this->rentFilters($request, $flow, $properties, $period);
        $payments = $this->payments($company, $flow, $filters, $period)->limit(self::DOWNLOAD_LIMIT + 1)->get();

        // A report with payments missing from it would be wrong without saying so.
        abort_if($payments->count() > self::DOWNLOAD_LIMIT, 422, 'Too many payments for one download.');

        return response()->json(['rows' => $this->rows($company, $payments, $properties, $filters)]);
    }

    /**
     * The rent payments the filters leave, the latest first. Charges other
     * than rent on a short-term rental, and old deposit cheques to
     * landlords, are not rent and stay out.
     *
     * @param  array<string, mixed>  $filters
     * @param  array{from: ?string, to: ?string}  $period
     */
    private function payments(Company $company, string $flow, array $filters, array $period): QueryBuilder
    {
        $kinds = $filters['kind'] === '' ? self::RENT_KINDS[$flow] : [$filters['kind']];
        $search = $filters['search'];
        $notRent = fn (string $category, string $table) => fn (QueryBuilder $query) => $query
            ->where('category', $category)
            ->whereIn('record_id', DB::table($table)->where('company_id', $company->id)->whereNot('purpose', 'rent')->select('id'));

        return $this->wherePeriod($this->cashLedger($company, false, $filters['property'] === '' ? null : (int) $filters['property']), 'date', $period)
            ->whereIn('category', array_keys(array_intersect(self::LEDGER_KINDS, $kinds)))
            ->whereNot($notRent('rental_payment', 'rental_payments'))
            ->whereNot($notRent('landlord_rent', 'cheques'))
            ->when($search !== '', fn (QueryBuilder $query) => $query->where(fn (QueryBuilder $query) => $query
                ->whereLike('party', "%{$search}%")
                ->orWhereLike('number', "%{$search}%")
                ->orWhereLike('detail', "%{$search}%")))
            ->orderByDesc('date')
            ->orderBy('category')
            ->orderByDesc('record_id');
    }

    /**
     * How many payments and how much, for each kind of agreement and altogether.
     *
     * @return array{kinds: list<array{kind: string, count: int, amount: float}>, count: int, amount: float}
     */
    private function totals(QueryBuilder $payments, string $flow): array
    {
        $rows = $payments->reorder()->groupBy('category')->selectRaw('category, count(*) as aggregate, sum(amount) as total')->get()->keyBy(fn (object $row) => self::LEDGER_KINDS[$row->category]);
        $kinds = array_map(fn (string $kind) => [
            'kind' => $kind,
            'count' => (int) ($rows[$kind]->aggregate ?? 0),
            'amount' => round((float) ($rows[$kind]->total ?? 0), 2),
        ], self::RENT_KINDS[$flow]);

        return ['kinds' => $kinds, 'count' => array_sum(array_column($kinds, 'count')), 'amount' => round(array_sum(array_column($kinds, 'amount')), 2)];
    }

    /**
     * Payments as the report lists them, each with its agreement, its
     * properties and the days of rent it paid for.
     *
     * @param  Collection<int, object>  $payments
     * @param  Collection<int, Property>  $properties
     * @param  array<string, mixed>  $filters
     * @return Collection<int, array<string, mixed>>
     */
    private function rows(Company $company, Collection $payments, Collection $properties, array $filters): Collection
    {
        $names = $properties->pluck('name', 'id');
        $ids = fn (string $category) => $payments->where('category', $category)->pluck('record_id');
        $clientPayments = $this->clientPaymentDetails($ids('client_payment'));
        $paidFor = [
            'rental_payment' => $this->periodsOf('rental_payments', $ids('rental_payment')),
            'landlord_rent' => $this->periodsOf('cheques', $ids('landlord_rent')),
        ];
        $parts = $filters['property'] !== '' || $clientPayments === []
            ? collect()
            : $this->clientPaymentParts($company)->whereIn('payment_id', array_keys($clientPayments))->get()->groupBy('payment_id');

        return $payments->map(function (object $row) use ($names, $clientPayments, $paidFor, $parts, $filters) {
            $isClientPayment = $row->category === 'client_payment';
            $details = $isClientPayment ? $clientPayments[$row->record_id] : $paidFor[$row->category][$row->record_id];
            $propertyIds = match (true) {
                $filters['property'] !== '' => [(int) $filters['property']],
                $isClientPayment => $parts->get($row->record_id, collect())->pluck('property_id')->all(),
                default => [$row->property_id],
            };

            return [
                'key' => "{$row->category}-{$row->record_id}",
                'kind' => self::LEDGER_KINDS[$row->category],
                'category' => $row->category,
                'recordId' => (int) $row->record_id,
                'parentId' => (int) $row->parent_id,
                'date' => substr((string) $row->date, 0, 10),
                'party' => $row->party,
                'number' => $row->number,
                'agreement' => $isClientPayment ? $details['agreement'] : $row->detail,
                'from' => $details['from'],
                'to' => $details['to'],
                'paidAhead' => $details['paidAhead'] ?? false,
                'method' => $row->method,
                'amount' => round((float) $row->amount, 2),
                'properties' => collect($propertyIds)->map(fn (int|string|null $id) => $names->get($id))->filter()->sort()->values()->all(),
            ];
        })->values();
    }

    /**
     * The days of rent each receipt or cheque pays for.
     *
     * @param  Collection<int, int>  $ids
     * @return Collection<int, array{from: ?string, to: ?string}>
     */
    private function periodsOf(string $table, Collection $ids): Collection
    {
        return DB::table($table)->whereIn('id', $ids)->get(['id', 'period_start', 'period_end'])
            ->mapWithKeys(fn (object $row) => [$row->id => ['from' => $this->day($row->period_start), 'to' => $this->day($row->period_end)]]);
    }

    /**
     * The contracts each client payment is for and the days it pays: its
     * cheque's, or those of the invoices it settled. `paidAhead` when part
     * of it is credit for its contract's invoices still to come.
     *
     * @param  Collection<int, int>  $ids
     * @return array<int, array{agreement: ?string, from: ?string, to: ?string, paidAhead: bool}>
     */
    private function clientPaymentDetails(Collection $ids): array
    {
        if ($ids->isEmpty()) {
            return [];
        }

        $settled = DB::table('payment_allocations')
            ->join('invoices', 'invoices.id', '=', 'payment_allocations.invoice_id')
            ->leftJoin('contracts', 'contracts.id', '=', 'invoices.contract_id')
            ->whereIn('payment_allocations.payment_id', $ids)
            ->get(['payment_allocations.payment_id', 'payment_allocations.amount', 'invoices.period_start', 'invoices.period_end', 'contracts.contract_number'])
            ->groupBy('payment_id');

        return DB::table('payments')
            ->leftJoin('contracts', 'contracts.id', '=', 'payments.contract_id')
            ->leftJoin('cheques', 'cheques.id', '=', 'payments.cheque_id')
            ->whereIn('payments.id', $ids)
            ->get(['payments.id', 'payments.amount', 'contracts.contract_number', 'cheques.period_start', 'cheques.period_end'])
            ->mapWithKeys(function (object $payment) use ($settled) {
                $invoices = $settled->get($payment->id, collect());
                $hasChequePeriod = $payment->period_start !== null;

                return [(int) $payment->id => [
                    'agreement' => $invoices->pluck('contract_number')->push($payment->contract_number)->filter()->unique()->implode(', ') ?: null,
                    'from' => $this->day($hasChequePeriod ? $payment->period_start : $invoices->min('period_start')),
                    'to' => $this->day($hasChequePeriod ? $payment->period_end : $invoices->max('period_end')),
                    'paidAhead' => ! $hasChequePeriod && $payment->contract_number !== null && (float) $payment->amount - (float) $invoices->sum('amount') > 0.005,
                ]];
            })
            ->all();
    }

    private function day(?string $date): ?string
    {
        return $date === null ? null : substr($date, 0, 10);
    }
}
