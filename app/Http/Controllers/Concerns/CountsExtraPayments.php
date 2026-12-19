<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Company;
use App\Models\Payment;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;

/**
 * The extra payments (commissions, deposits and extra income) for a company
 * that counts them as revenue (Company::countsExtraPaymentsAsRevenue()).
 *
 * What was received comes in on the day it was received. What was paid out
 * of it, such as a deposit given back or a provider's share handed over,
 * goes out on the day it was paid. Money kept, such as a deposit held for
 * damage, has already come in and moves no further. A deposit used for rent
 * came in as the deposit, so the rent paid "by deposit" is not counted again
 * (see withoutRentFromDeposits()).
 */
trait CountsExtraPayments
{
    /**
     * Each kind of extra payment: its table and the column its number is in.
     *
     * @var array<string, array{0: string, 1: string}>
     */
    private const EXTRA_PAYMENT_TABLES = [
        'commission' => ['commissions', 'commission_number'],
        'deposit' => ['deposits', 'deposit_number'],
        'extra_income' => ['extra_incomes', 'income_number'],
    ];

    /**
     * Every extra payment received, one row each with the columns kind,
     * record_id, property_id, date, party, number, detail, method and amount.
     */
    protected function extraPaymentsReceived(Company $company): QueryBuilder
    {
        $received = function (string $kind, string $party, ?string $detail) use ($company): QueryBuilder {
            [$table, $number] = self::EXTRA_PAYMENT_TABLES[$kind];

            return DB::table($table)
                ->when($party === 'clients.name', fn (QueryBuilder $query) => $query->leftJoin('clients', 'clients.id', '=', "{$table}.client_id"))
                ->where("{$table}.company_id", $company->id)
                ->where("{$table}.status", 'received')
                ->whereNotNull("{$table}.received_on")
                ->select([
                    DB::raw("'{$kind}' as kind"),
                    "{$table}.id as record_id",
                    "{$table}.property_id as property_id",
                    "{$table}.received_on as date",
                    "{$party} as party",
                    "{$table}.{$number} as number",
                    $detail === null ? DB::raw('null as detail') : "{$detail} as detail",
                    "{$table}.method as method",
                    "{$table}.amount as amount",
                ]);
        };

        return $received('commission', 'clients.name', null)
            ->unionAll($received('deposit', 'clients.name', null))
            ->unionAll($received('extra_income', 'extra_incomes.received_from', 'extra_incomes.title'));
    }

    /**
     * Every payment out of an extra payment, one row each with the columns
     * kind, record_id (the settlement), parent_id (the extra payment),
     * property_id, date, party, number, detail, method and amount.
     */
    protected function extraPaymentsPaidOut(Company $company): QueryBuilder
    {
        $paidOut = function (string $kind) use ($company): QueryBuilder {
            [$table, $number] = self::EXTRA_PAYMENT_TABLES[$kind];

            return DB::table('settlements')
                ->join($table, fn ($join) => $join->on("{$table}.id", '=', 'settlements.settleable_id')->where('settlements.settleable_type', $kind))
                ->where('settlements.company_id', $company->id)
                ->where('settlements.type', 'paid')
                ->select([
                    DB::raw("'{$kind}' as kind"),
                    'settlements.id as record_id',
                    'settlements.settleable_id as parent_id',
                    "{$table}.property_id as property_id",
                    'settlements.settled_on as date',
                    'settlements.paid_to as party',
                    "{$table}.{$number} as number",
                    'settlements.reference as detail',
                    'settlements.method as method',
                    'settlements.amount as amount',
                ]);
        };

        return $paidOut('commission')->unionAll($paidOut('deposit'))->unionAll($paidOut('extra_income'));
    }

    /**
     * Leave out of `$query` the rent paid "by deposit", for a company whose
     * deposits came in as revenue already.
     */
    protected function withoutRentFromDeposits(QueryBuilder $query, Company $company, string $methodColumn): QueryBuilder
    {
        return $query->when($company->countsExtraPaymentsAsRevenue(), fn (QueryBuilder $query) => $query->where($methodColumn, '!=', Payment::FROM_DEPOSIT));
    }
}
