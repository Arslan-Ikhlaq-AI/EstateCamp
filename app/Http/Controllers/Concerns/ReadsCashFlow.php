<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Company;
use App\Models\RentalPayment;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;

/**
 * Every movement of the company's money in one list, for the payments
 * overview and the reports: what came in (client payments that cleared,
 * receipts from individuals renting rooms and property income such as
 * parking) and what went out (landlord and maintenance contractor cheques
 * that cleared, maintenance bills paid, property expenses and salaries
 * paid). Money still on its
 * way, such as a cheque not yet cleared, is left out until it moves. The
 * extra payments (commissions, deposits and extra income) and their
 * settlements are kept out, unless the company counts them as revenue:
 * then what they took in and paid out is here too (see CountsExtraPayments).
 *
 * Each row has the same columns whatever it came from: category,
 * direction (in or out), record_id and parent_id (to link to it), date,
 * party, number, detail, method, amount and property_id (null for a client
 * payment, which can be for several properties: see clientPaymentParts()).
 *
 * It can be kept to one property. Most money sits at a property of its own:
 * a rental's, a lease's, a maintenance contract's or a bill's. A client
 * payment counts for the part of it that property takes, as in
 * ReadsPropertyMoney, and a salary where the staff member is based, so head
 * office salaries and payments for no contract are in no property's ledger.
 */
trait ReadsCashFlow
{
    use CountsExtraPayments, SharesContractMoney;

    /**
     * The kinds of money movement, by direction.
     */
    public const CASH_CATEGORIES = [
        'in' => ['client_payment', 'rental_payment', 'property_income'],
        'out' => ['landlord_rent', 'maintenance', 'salary', 'maintenance_contract', 'other_payment'],
    ];

    /**
     * The extra payments' kinds of money movement, by direction, for a
     * company that counts them as revenue.
     */
    public const EXTRA_CASH_CATEGORIES = [
        'in' => ['commission', 'deposit', 'extra_income'],
        'out' => ['extra_paid_out'],
    ];

    /**
     * How money moves, as the ledger names it.
     */
    public const CASH_METHODS = ['cash', 'bank_transfer', 'cheque', 'card', 'deposit'];

    /**
     * The company's ledger as a query to narrow, total or page through,
     * or the part of it at `$propertyId`. Salaries are left out for those
     * who may not see the payroll. The extra payments are in only for a
     * company that counts them as revenue.
     */
    protected function cashLedger(Company $company, bool $withSalaries, ?int $propertyId = null): QueryBuilder
    {
        $id = $company->id;
        $atProperty = fn (string $column) => fn (QueryBuilder $query) => $query->when($propertyId !== null, fn (QueryBuilder $query) => $query->where($column, $propertyId));

        $ledger = DB::table('payments')
            ->join('clients', 'clients.id', '=', 'payments.client_id')
            ->when($propertyId !== null, fn (QueryBuilder $query) => $query->joinSub($this->clientPaymentParts($company, $propertyId), 'property_parts', 'property_parts.payment_id', '=', 'payments.id'))
            ->where('payments.company_id', $id)
            ->where('payments.status', 'cleared')
            ->tap(fn (QueryBuilder $payments) => $this->withoutRentFromDeposits($payments, $company, 'payments.method'))
            ->select([
                DB::raw("'client_payment' as category"),
                DB::raw("'in' as direction"),
                'payments.id as record_id',
                'payments.client_id as parent_id',
                'payments.received_on as date',
                'clients.name as party',
                'payments.payment_number as number',
                'payments.reference as detail',
                'payments.method as method',
                $propertyId === null ? 'payments.amount' : 'property_parts.amount',
                DB::raw('cast(null as integer) as property_id'),
            ])
            ->unionAll(DB::table('rental_payments')
                ->join('room_rentals', 'room_rentals.id', '=', 'rental_payments.room_rental_id')
                ->join('clients', 'clients.id', '=', 'room_rentals.client_id')
                ->where('rental_payments.company_id', $id)
                ->where('rental_payments.status', 'cleared')
                ->tap(fn (QueryBuilder $receipts) => RentalPayment::whereCountsAsRevenue($receipts))
                ->tap(fn (QueryBuilder $receipts) => $this->withoutRentFromDeposits($receipts, $company, 'rental_payments.method'))
                ->tap($atProperty('room_rentals.property_id'))
                ->select([
                    DB::raw("'rental_payment'"),
                    DB::raw("'in'"),
                    'rental_payments.id',
                    'rental_payments.room_rental_id',
                    'rental_payments.paid_on',
                    'clients.name',
                    'rental_payments.receipt_number',
                    'room_rentals.rental_number',
                    'rental_payments.method',
                    'rental_payments.amount',
                    'room_rentals.property_id',
                ]))
            ->unionAll(DB::table('property_incomes')
                ->where('property_incomes.company_id', $id)
                ->where('property_incomes.status', 'received')
                ->tap($atProperty('property_incomes.property_id'))
                ->select([
                    DB::raw("'property_income'"),
                    DB::raw("'in'"),
                    'property_incomes.id',
                    'property_incomes.property_id',
                    'property_incomes.received_on',
                    'property_incomes.received_from',
                    'property_incomes.income_number',
                    'property_incomes.title',
                    'property_incomes.method',
                    'property_incomes.amount',
                    'property_incomes.property_id',
                ]))
            ->unionAll(DB::table('cheques')
                ->join('head_leases', fn ($join) => $join->on('head_leases.id', '=', 'cheques.chequeable_id')->where('cheques.chequeable_type', 'head_lease'))
                ->join('landlords', 'landlords.id', '=', 'head_leases.landlord_id')
                ->where('cheques.company_id', $id)
                ->where('cheques.direction', 'issued')
                ->where('cheques.status', 'cleared')
                ->tap($atProperty('head_leases.property_id'))
                ->select([
                    DB::raw("'landlord_rent'"),
                    DB::raw("'out'"),
                    'cheques.id',
                    'head_leases.id',
                    'cheques.cleared_on',
                    'landlords.name',
                    'cheques.cheque_number',
                    'head_leases.lease_number',
                    DB::raw("'cheque'"),
                    'cheques.amount',
                    'head_leases.property_id',
                ]))
            ->unionAll(DB::table('cheques')
                ->join('maintenance_contracts', fn ($join) => $join->on('maintenance_contracts.id', '=', 'cheques.chequeable_id')->where('cheques.chequeable_type', 'maintenance_contract'))
                ->where('cheques.company_id', $id)
                ->where('cheques.direction', 'issued')
                ->where('cheques.status', 'cleared')
                ->tap($atProperty('maintenance_contracts.property_id'))
                ->select([
                    DB::raw("'maintenance_contract'"),
                    DB::raw("'out'"),
                    'cheques.id',
                    'maintenance_contracts.id',
                    'cheques.cleared_on',
                    'maintenance_contracts.vendor_name',
                    'cheques.cheque_number',
                    'maintenance_contracts.contract_number',
                    DB::raw("'cheque'"),
                    'cheques.amount',
                    'maintenance_contracts.property_id',
                ]))
            ->unionAll(DB::table('maintenance_jobs')
                ->where('maintenance_jobs.company_id', $id)
                ->whereNull('maintenance_jobs.deleted_at')
                ->whereNotNull('maintenance_jobs.paid_on')
                ->where('maintenance_jobs.amount', '>', 0)
                ->tap($atProperty('maintenance_jobs.property_id'))
                ->select([
                    DB::raw("'maintenance'"),
                    DB::raw("'out'"),
                    'maintenance_jobs.id',
                    'maintenance_jobs.property_id',
                    'maintenance_jobs.paid_on',
                    'maintenance_jobs.vendor_name',
                    'maintenance_jobs.voucher_number',
                    'maintenance_jobs.title',
                    'maintenance_jobs.payment_method',
                    'maintenance_jobs.amount',
                    'maintenance_jobs.property_id',
                ]))
            ->unionAll(DB::table('other_payments')
                ->where('other_payments.company_id', $id)
                ->where('other_payments.status', 'paid')
                ->tap($atProperty('other_payments.property_id'))
                ->select([
                    DB::raw("'other_payment'"),
                    DB::raw("'out'"),
                    'other_payments.id',
                    'other_payments.property_id',
                    'other_payments.payment_date',
                    'other_payments.paid_to',
                    'other_payments.payment_number',
                    'other_payments.title',
                    'other_payments.method',
                    'other_payments.amount',
                    'other_payments.property_id',
                ]));

        if ($withSalaries) {
            // Each payment towards a salary, so one paid in parts goes out on each day it was paid.
            $ledger->unionAll(DB::table('salary_payouts')
                ->join('salary_payments', 'salary_payments.id', '=', 'salary_payouts.salary_payment_id')
                ->join('staff_members', 'staff_members.id', '=', 'salary_payments.staff_member_id')
                ->where('salary_payouts.company_id', $id)
                ->tap($atProperty('staff_members.property_id'))
                ->select([
                    DB::raw("'salary'"),
                    DB::raw("'out'"),
                    'salary_payouts.id',
                    'salary_payments.staff_member_id',
                    'salary_payouts.paid_on',
                    'staff_members.full_name',
                    'staff_members.employee_number',
                    'salary_payouts.reference',
                    'salary_payouts.payment_method',
                    'salary_payouts.amount',
                    'staff_members.property_id',
                ]));
        }

        if ($company->countsExtraPaymentsAsRevenue()) {
            $ledger->unionAll(DB::query()
                ->fromSub($this->extraPaymentsReceived($company), 'extra_in')
                ->tap($atProperty('extra_in.property_id'))
                ->select(['kind', DB::raw("'in'"), 'record_id', 'property_id', 'date', 'party', 'number', 'detail', 'method', 'amount', 'property_id']))
                ->unionAll(DB::query()
                    ->fromSub($this->extraPaymentsPaidOut($company), 'extra_out')
                    ->tap($atProperty('extra_out.property_id'))
                    ->select([DB::raw("'extra_paid_out'"), DB::raw("'out'"), 'record_id', 'parent_id', 'date', 'party', 'number', 'detail', 'method', 'amount', 'property_id']));
        }

        return DB::query()->fromSub($ledger, 'ledger');
    }

    /**
     * What of each client payment belongs to each property it is for, or to
     * `$propertyId` alone (`payment_id`, `property_id`, `amount`): a property's
     * share of what the payment settled on each contract's invoices, and of
     * what it paid beyond them, as credit, to the contract it was collected
     * for. Payments that touch no contract, or none renting there, are left out.
     */
    protected function clientPaymentParts(Company $company, ?int $propertyId = null): QueryBuilder
    {
        $shares = $this->contractShares($company, $propertyId);

        $settled = DB::table('payment_allocations')
            ->join('invoices', 'invoices.id', '=', 'payment_allocations.invoice_id')
            ->joinSub($shares, 'shares', 'shares.contract_id', '=', 'invoices.contract_id')
            ->selectRaw('payment_allocations.payment_id, shares.property_id, payment_allocations.amount * shares.share as amount');

        $allocated = DB::table('payment_allocations')->groupBy('payment_id')->selectRaw('payment_id, sum(amount) as amount');
        $credit = DB::table('payments')
            ->leftJoinSub($allocated, 'allocated', 'allocated.payment_id', '=', 'payments.id')
            ->joinSub($shares, 'shares', 'shares.contract_id', '=', 'payments.contract_id')
            ->whereRaw('payments.amount > coalesce(allocated.amount, 0)')
            ->selectRaw('payments.id as payment_id, shares.property_id, (payments.amount - coalesce(allocated.amount, 0)) * shares.share as amount');

        return DB::query()->fromSub($settled->unionAll($credit), 'parts')->groupBy('payment_id', 'property_id')->selectRaw('payment_id, property_id, sum(amount) as amount');
    }

    /**
     * The categories a user can see in the ledger: the extra payments' only
     * when `$withExtraPayments` (the company counts them as revenue).
     *
     * @return list<string>
     */
    protected function cashCategories(bool $withSalaries, bool $withExtraPayments = false): array
    {
        $extra = $withExtraPayments ? self::EXTRA_CASH_CATEGORIES : ['in' => [], 'out' => []];

        return array_values(array_filter(
            [...self::CASH_CATEGORIES['in'], ...$extra['in'], ...self::CASH_CATEGORIES['out'], ...$extra['out']],
            fn (string $category) => $withSalaries || $category !== 'salary',
        ));
    }

    /**
     * Totals of `$ledger` by category, every category present (zero when
     * nothing moved).
     *
     * @param  list<string>  $categories
     * @return array<string, array{count: int, amount: float}>
     */
    protected function cashTotals(QueryBuilder $ledger, array $categories): array
    {
        $rows = (clone $ledger)
            ->groupBy('category')
            ->selectRaw('category, count(*) as aggregate, sum(amount) as total')
            ->get()
            ->keyBy('category');

        return collect($categories)
            ->mapWithKeys(fn (string $category) => [$category => [
                'count' => (int) ($rows[$category]->aggregate ?? 0),
                'amount' => round((float) ($rows[$category]->total ?? 0), 2),
            ]])
            ->all();
    }

    /**
     * Money in and out of `$ledger` by how it moved, every method present.
     *
     * @return array<string, array<string, float>>
     */
    protected function cashByMethod(QueryBuilder $ledger): array
    {
        $rows = (clone $ledger)->groupBy('direction', 'method')->selectRaw('direction, method, sum(amount) as total')->get();

        return collect(['in', 'out'])
            ->mapWithKeys(fn (string $direction) => [$direction => collect(self::CASH_METHODS)
                ->mapWithKeys(fn (string $method) => [$method => round((float) $rows->where('direction', $direction)->where('method', $method)->sum('total'), 2)])
                ->all()])
            ->all();
    }

    /**
     * Who `$ledger` moved the most money from or to in `$direction`, most
     * first: each party's name, how many payments and how much.
     *
     * @return list<array{party: string, count: int, amount: float}>
     */
    protected function cashByParty(QueryBuilder $ledger, string $direction, int $limit): array
    {
        return (clone $ledger)
            ->where('direction', $direction)
            ->whereNotNull('party')
            ->groupBy('party')
            ->selectRaw('party, count(*) as aggregate, sum(amount) as total')
            ->orderByDesc('total')
            ->orderBy('party')
            ->limit($limit)
            ->get()
            ->map(fn (object $row) => ['party' => $row->party, 'count' => (int) $row->aggregate, 'amount' => round((float) $row->total, 2)])
            ->all();
    }

    /**
     * Money moved in each of `$months` (`Y-m`, oldest first), by category
     * and in and out together.
     *
     * @param  list<string>  $months
     * @return list<array{month: string, categories: array<string, float>, in: float, out: float}>
     */
    protected function cashByMonth(Company $company, bool $withSalaries, array $months): array
    {
        $rows = $this->cashLedger($company, $withSalaries)
            ->whereDate('date', '>=', "{$months[0]}-01")
            ->whereDate('date', '<=', CarbonImmutable::parse(end($months).'-01')->endOfMonth()->toDateString())
            ->groupBy('date', 'category', 'direction')
            ->selectRaw('date, category, direction, sum(amount) as total')
            ->get();

        $table = [];

        foreach ($months as $month) {
            $table[$month] = ['month' => $month, 'categories' => array_fill_keys($this->cashCategories($withSalaries, $company->countsExtraPaymentsAsRevenue()), 0.0), 'in' => 0.0, 'out' => 0.0];
        }

        foreach ($rows as $row) {
            $month = substr((string) $row->date, 0, 7);

            if (isset($table[$month])) {
                $table[$month]['categories'][$row->category] = round($table[$month]['categories'][$row->category] + (float) $row->total, 2);
                $table[$month][$row->direction] = round($table[$month][$row->direction] + (float) $row->total, 2);
            }
        }

        return array_values($table);
    }

    /**
     * Money in and out for each day of `$ledger`.
     *
     * @return list<array{date: string, direction: string, total: float}>
     */
    protected function cashByDay(QueryBuilder $ledger): array
    {
        return (clone $ledger)
            ->groupBy('date', 'direction')
            ->selectRaw('date, direction, sum(amount) as total')
            ->get()
            ->map(fn (object $row) => ['date' => substr((string) $row->date, 0, 10), 'direction' => $row->direction, 'total' => (float) $row->total])
            ->all();
    }
}
