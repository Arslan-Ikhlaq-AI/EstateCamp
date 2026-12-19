<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\FiltersByPeriod;
use App\Http\Controllers\Concerns\ListsRecords;
use App\Http\Controllers\Concerns\PreparesReports;
use App\Http\Controllers\Concerns\ReadsCashFlow;
use App\Models\Company;
use App\Models\Property;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The cash report: every payment made in cash over a period, in or out,
 * and what each person paid or was paid in cash altogether; for every
 * property or one, narrowed by amount, kind and name. It reads the same
 * ledger as the payments overview, so the two always agree. The whole of
 * what is shown can be downloaded, not only the page on screen.
 */
class CashReportController extends Controller
{
    use FiltersByPeriod, ListsRecords, PreparesReports, ReadsCashFlow;

    /**
     * The most payments one download holds.
     */
    private const DOWNLOAD_LIMIT = 20000;

    private const VIEWS = ['payments', 'people'];

    private const SORTS = ['date', 'amount'];

    public function index(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Reports/Cash', ['company' => null]);
        }

        $properties = $company->properties()->orderBy('name')->get(['id', 'name', 'code']);
        $categories = $this->cashCategories(Gate::allows('salaries.view'), $company->countsExtraPaymentsAsRevenue());
        $period = $this->periodFilter($request, 'this_month');
        $filters = $this->filters($request, $properties, $categories, $period);
        $cash = fn (?string $except = null) => $this->cash($company, $filters, $period, $except);

        return Inertia::render('Reports/Cash', [
            'company' => $this->reportCompany($company),
            'prepared' => $this->preparedBy($company, $request),
            'period' => $period,
            'filters' => $filters,
            'properties' => $properties->map(fn (Property $property) => $property->only(['id', 'name', 'code']))->all(),
            'kinds' => $this->facetOptions($categories, $this->countBy($cash('category'), 'category')),
            'totals' => $this->totals($cash()),
            'rows' => $filters['view'] === 'people'
                ? $this->people($cash(), $filters)->paginate($filters['perPage'])->withQueryString()->through($this->personRow(...))
                : $this->paymentsPage($company, $this->sorted($cash(), $filters)->paginate($filters['perPage'])->withQueryString()),
            'downloadLimit' => self::DOWNLOAD_LIMIT,
        ]);
    }

    /**
     * Everything the filters leave, for the browser to make into a PDF or
     * a spreadsheet in the user's language.
     */
    public function download(Request $request): JsonResponse
    {
        $company = Company::findOrFail($request->user()->company_id);
        $period = $this->periodFilter($request, 'this_month');
        $filters = $this->filters(
            $request,
            $company->properties()->get(['id', 'name', 'code']),
            $this->cashCategories(Gate::allows('salaries.view'), $company->countsExtraPaymentsAsRevenue()),
            $period,
        );
        $cash = fn () => $this->cash($company, $filters, $period);
        $totals = $this->totals($cash());

        // A report with payments missing from it would be wrong without saying so.
        abort_if($totals['in']['count'] + $totals['out']['count'] > self::DOWNLOAD_LIMIT, 422, 'Too many payments for one download.');

        return response()->json([
            'prepared' => $this->preparedBy($company, $request),
            'totals' => $totals,
            'payments' => $this->paymentRows($company, $this->sorted($cash(), $filters)->get()),
            'people' => $this->people($cash(), $filters)->get()->map($this->personRow(...)),
        ]);
    }

    /**
     * What the report is narrowed by, read from the query string. Anything
     * unreadable is dropped, so a stale or hand-edited link still opens.
     *
     * @param  Collection<int, Property>  $properties
     * @param  list<string>  $categories
     * @param  array{value: string}  $period
     * @return array<string, mixed>
     */
    private function filters(Request $request, Collection $properties, array $categories, array $period): array
    {
        $oneOf = fn (string $key, array $values, string $default) => in_array($request->query($key), $values, true) ? $request->query($key) : $default;

        return [
            ...$this->listFilters($request, ['category' => $categories]),
            'period' => $period['value'],
            'property' => (string) ($properties->firstWhere('id', $request->integer('property'))?->id ?? ''),
            'flow' => $oneOf('flow', ['in', 'out'], ''),
            'min' => $this->amountFilter($request, 'min'),
            'max' => $this->amountFilter($request, 'max'),
            'view' => $oneOf('view', self::VIEWS, self::VIEWS[0]),
            'sort' => $oneOf('sort', self::SORTS, self::SORTS[0]),
            'direction' => $oneOf('direction', ['asc', 'desc'], 'desc'),
        ];
    }

    /**
     * An amount typed into the filters, or '' when it is not one.
     */
    private function amountFilter(Request $request, string $key): string
    {
        $value = $request->query($key);

        return is_string($value) && preg_match('/^\d{1,12}(\.\d{1,2})?$/', $value) ? $value : '';
    }

    /**
     * The payments made in cash that the filters leave, without the filter
     * on kind when `$except` names it. At one property, a client's payment
     * counts for the part of it that property takes, as in the overview.
     *
     * @param  array<string, mixed>  $filters
     * @param  array{from: ?string, to: ?string}  $period
     */
    private function cash(Company $company, array $filters, array $period, ?string $except = null): QueryBuilder
    {
        $ledger = $this->cashLedger($company, Gate::allows('salaries.view'), $filters['property'] === '' ? null : (int) $filters['property']);
        $search = $filters['search'];

        // Amounts are compared as they are shown, to the fils.
        return $this->wherePeriod($ledger, 'date', $period)
            ->where('method', 'cash')
            ->when($filters['flow'] !== '', fn (QueryBuilder $query) => $query->where('ledger.direction', $filters['flow']))
            ->when($filters['min'] !== '', fn (QueryBuilder $query) => $query->whereRaw('round(amount, 2) >= cast(? as decimal(14, 2))', [$filters['min']]))
            ->when($filters['max'] !== '', fn (QueryBuilder $query) => $query->whereRaw('round(amount, 2) <= cast(? as decimal(14, 2))', [$filters['max']]))
            ->when($except !== 'category' && $filters['category'] !== [], fn (QueryBuilder $query) => $query->whereIn('category', $filters['category']))
            ->when($search !== '', fn (QueryBuilder $query) => $query->where(fn (QueryBuilder $query) => $query
                ->whereLike('party', "%{$search}%")
                ->orWhereLike('number', "%{$search}%")
                ->orWhereLike('detail', "%{$search}%")));
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    private function sorted(QueryBuilder $cash, array $filters): QueryBuilder
    {
        return $cash
            ->orderBy($filters['sort'], $filters['direction'])
            ->when($filters['sort'] !== 'date', fn (QueryBuilder $query) => $query->orderByDesc('date'))
            ->orderBy('category')
            ->orderByDesc('record_id');
    }

    /**
     * Cash in and out: how many payments and how much each way.
     *
     * @return array{in: array{count: int, amount: float}, out: array{count: int, amount: float}}
     */
    private function totals(QueryBuilder $cash): array
    {
        $rows = $cash->groupBy('direction')->selectRaw('direction, count(*) as aggregate, sum(amount) as total')->get()->keyBy('direction');
        $total = fn (string $direction) => ['count' => (int) ($rows[$direction]->aggregate ?? 0), 'amount' => round((float) ($rows[$direction]->total ?? 0), 2)];

        return ['in' => $total('in'), 'out' => $total('out')];
    }

    /**
     * Each person or company the cash came from or went to, with what they
     * paid and were paid. Clients are told apart by who they are, so two
     * people of one name keep a line each; others by their name.
     *
     * @param  array<string, mixed>  $filters
     */
    private function people(QueryBuilder $cash, array $filters): QueryBuilder
    {
        $named = DB::query()
            ->fromSub($cash, 'cash')
            ->leftJoin('room_rentals', fn ($join) => $join->on('room_rentals.id', '=', 'cash.parent_id')->where('cash.category', 'rental_payment'))
            ->selectRaw("cash.party, cash.direction, cash.amount, cash.date, case when cash.category = 'client_payment' then cash.parent_id else room_rentals.client_id end as client_id");

        $people = DB::query()
            ->fromSub($named, 'named')
            ->groupBy('client_id', 'party')
            ->selectRaw("client_id, party, count(*) as payments, max(date) as last_date, sum(amount) as total, sum(case when direction = 'in' then amount else 0 end) as received, sum(case when direction = 'out' then amount else 0 end) as paid_out");

        return DB::query()
            ->fromSub($people, 'people')
            ->orderBy($filters['sort'] === 'amount' ? 'total' : 'last_date', $filters['direction'])
            ->orderBy('party')
            ->orderBy('client_id');
    }

    /**
     * @return array{key: string, clientId: ?int, party: ?string, payments: int, lastDate: string, received: float, paidOut: float}
     */
    private function personRow(object $row): array
    {
        return [
            'key' => "{$row->client_id}-{$row->party}",
            'clientId' => $row->client_id === null ? null : (int) $row->client_id,
            'party' => $row->party,
            'payments' => (int) $row->payments,
            'lastDate' => substr((string) $row->last_date, 0, 10),
            'received' => round((float) $row->received, 2),
            'paidOut' => round((float) $row->paid_out, 2),
        ];
    }

    private function paymentsPage(Company $company, LengthAwarePaginator $page): LengthAwarePaginator
    {
        return $page->setCollection($this->paymentRows($company, $page->getCollection()));
    }

    /**
     * Ledger rows as the report shows them, each with the properties it is for.
     *
     * @param  Collection<int, object>  $rows
     * @return Collection<int, array<string, mixed>>
     */
    private function paymentRows(Company $company, Collection $rows): Collection
    {
        $properties = $this->propertiesOf($company, $rows);

        return $rows->map(fn (object $row) => [
            'key' => "{$row->category}-{$row->record_id}",
            'category' => $row->category,
            'direction' => $row->direction,
            'recordId' => (int) $row->record_id,
            'parentId' => $row->parent_id === null ? null : (int) $row->parent_id,
            'date' => substr((string) $row->date, 0, 10),
            'party' => $row->party,
            'number' => $row->number,
            'detail' => $row->detail,
            'properties' => $properties["{$row->category}-{$row->record_id}"] ?? [],
            'amount' => round((float) $row->amount, 2),
        ]);
    }

    /**
     * The names of the properties each ledger row is for, by its key: where
     * a rental, bill or expense is, where a staff member is based, and every
     * property rented by the contracts a client's payment went to.
     *
     * @param  Collection<int, object>  $rows
     * @return array<string, list<string>>
     */
    private function propertiesOf(Company $company, Collection $rows): array
    {
        $names = DB::table('properties')->where('company_id', $company->id)->pluck('name', 'id');
        $byCategory = $rows->groupBy('category');
        $ids = fn (string $category, string $column) => ($byCategory[$category] ?? collect())->pluck($column)->filter()->unique()->values();
        $rentals = DB::table('room_rentals')->whereIn('id', $ids('rental_payment', 'parent_id'))->pluck('property_id', 'id');
        $staff = DB::table('staff_members')->whereIn('id', $ids('salary', 'parent_id'))->pluck('property_id', 'id');
        $paidOut = $ids('extra_paid_out', 'record_id');
        $settlements = $paidOut->isEmpty()
            ? collect()
            : DB::query()->fromSub($this->extraPaymentsPaidOut($company), 'extra_out')->whereIn('record_id', $paidOut)->pluck('property_id', 'record_id');
        $clientPayments = $this->clientPaymentProperties($ids('client_payment', 'record_id'));

        return $rows
            ->mapWithKeys(function (object $row) use ($names, $rentals, $staff, $settlements, $clientPayments): array {
                $propertyIds = match ($row->category) {
                    'client_payment' => $clientPayments[$row->record_id] ?? [],
                    'rental_payment' => [$rentals[$row->parent_id] ?? null],
                    'salary' => [$staff[$row->parent_id] ?? null],
                    'extra_paid_out' => [$settlements[$row->record_id] ?? null],
                    default => [$row->parent_id],
                };

                return ["{$row->category}-{$row->record_id}" => collect($propertyIds)->map(fn (int|string|null $id) => $names[$id ?? 0] ?? null)->filter()->sort()->values()->all()];
            })
            ->all();
    }

    /**
     * The properties rented by the contracts each client payment settled
     * invoices of, or was collected for.
     *
     * @param  Collection<int, int>  $paymentIds
     * @return array<int, list<int>>
     */
    private function clientPaymentProperties(Collection $paymentIds): array
    {
        if ($paymentIds->isEmpty()) {
            return [];
        }

        $contracts = DB::table('payment_allocations')
            ->join('invoices', 'invoices.id', '=', 'payment_allocations.invoice_id')
            ->whereIn('payment_allocations.payment_id', $paymentIds)
            ->select(['payment_allocations.payment_id', 'invoices.contract_id'])
            ->union(DB::table('payments')->whereIn('id', $paymentIds)->whereNotNull('contract_id')->select(['id', 'contract_id']));

        return DB::query()
            ->fromSub($contracts, 'paid')
            ->join('contract_lines', 'contract_lines.contract_id', '=', 'paid.contract_id')
            ->distinct()
            ->get(['paid.payment_id', 'contract_lines.property_id'])
            ->groupBy('payment_id')
            ->map(fn (Collection $rows) => $rows->pluck('property_id')->all())
            ->all();
    }
}
