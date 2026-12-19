<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Company;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The cash ledger as an income statement reads it: bills such as electricity
 * and water apart from the properties' other expenses, and bills, expenses,
 * property income and short-term tenants' other charges each with its type.
 */
trait ReadsIncomeStatement
{
    use ReadsCashFlow;

    /**
     * The property expenses that are bills.
     */
    private const BILL_TYPES = ['electricity', 'water', 'electricity_water', 'gas', 'drainage', 'internet_phone', 'waste'];

    /**
     * The statement's kinds of money a user can see: the ledger's, with
     * bills (`bill`) ahead of other property expenses.
     *
     * @return list<string>
     */
    protected function statementCategories(Company $company, bool $withSalaries): array
    {
        return collect($this->cashCategories($withSalaries, $company->countsExtraPaymentsAsRevenue()))
            ->flatMap(fn (string $category) => $category === 'other_payment' ? ['bill', $category] : [$category])
            ->all();
    }

    /**
     * The ledger (see cashLedger()) with bills as a category of their own
     * and a `type`, null for money that has none.
     */
    protected function statementLedger(Company $company, bool $withSalaries, ?int $propertyId = null): QueryBuilder
    {
        $record = fn (string $table, string $category) => fn ($join) => $join->on("{$table}.id", '=', 'ledger.record_id')->where('ledger.category', $category);
        $bills = implode(', ', array_fill(0, count(self::BILL_TYPES), '?'));

        $ledger = $this->cashLedger($company, $withSalaries, $propertyId)
            ->leftJoin('other_payments', $record('other_payments', 'other_payment'))
            ->leftJoin('property_incomes', $record('property_incomes', 'property_income'))
            ->leftJoin('rental_payments', $record('rental_payments', 'rental_payment'))
            ->select(['ledger.direction', 'ledger.record_id', 'ledger.date', 'ledger.party', 'ledger.method', 'ledger.amount', 'ledger.property_id'])
            ->selectRaw("case when other_payments.type in ({$bills}) then 'bill' else ledger.category end as category", self::BILL_TYPES)
            ->selectRaw("coalesce(other_payments.type, property_incomes.type, case when rental_payments.purpose = 'other' then 'other_charges' end) as type");

        return DB::query()->fromSub($ledger, 'ledger');
    }

    /**
     * What `$ledger` comes to for each category and type that has any.
     *
     * @return Collection<int, array{category: string, type: ?string, count: int, amount: float}>
     */
    protected function statementLines(QueryBuilder $ledger): Collection
    {
        return (clone $ledger)
            ->groupBy('category', 'type')
            ->selectRaw('category, type, count(*) as aggregate, sum(amount) as total')
            ->get()
            ->map(fn (object $row) => ['category' => $row->category, 'type' => $row->type, 'count' => (int) $row->aggregate, 'amount' => round((float) $row->total, 2)]);
    }

    /**
     * Money in and out of `$ledger` at each property. A client payment can
     * be for several properties, so each gets its part.
     *
     * @return array<int, array{in: float, out: float}>
     */
    protected function ledgerByProperty(Company $company, QueryBuilder $ledger): array
    {
        $money = [];
        $add = function (int $propertyId, string $direction, mixed $amount) use (&$money): void {
            $money[$propertyId] ??= ['in' => 0.0, 'out' => 0.0];
            $money[$propertyId][$direction] += (float) $amount;
        };

        (clone $ledger)
            ->whereNot('category', 'client_payment')
            ->whereNotNull('property_id')
            ->groupBy('property_id', 'direction')
            ->selectRaw('property_id, direction, sum(amount) as total')
            ->get()
            ->each(fn (object $row) => $add((int) $row->property_id, $row->direction, $row->total));

        DB::query()
            ->fromSub($this->clientPaymentParts($company), 'parts')
            ->whereIn('payment_id', (clone $ledger)->where('category', 'client_payment')->select('record_id'))
            ->groupBy('property_id')
            ->selectRaw('property_id, sum(amount) as total')
            ->get()
            ->each(fn (object $row) => $add((int) $row->property_id, 'in', $row->total));

        return $money;
    }

    /**
     * Each property that had money in or out, and last what belongs to none
     * of them (`id` null), so the rows add up to `$in` and `$out`.
     *
     * @param  list<array{id: int, name: string, code: ?string}>  $properties
     * @param  array<int, array{in: float, out: float}>  $money
     * @return list<array{id: ?int, name: ?string, code: ?string, in: float, out: float}>
     */
    protected function propertyRows(array $properties, array $money, float $in, float $out): array
    {
        $rows = collect($properties)
            ->map(fn (array $property) => [...$property, 'in' => round($money[$property['id']]['in'] ?? 0, 2), 'out' => round($money[$property['id']]['out'] ?? 0, 2)])
            ->filter(fn (array $row) => $row['in'] !== 0.0 || $row['out'] !== 0.0)
            ->values();
        $elsewhere = ['in' => round($in - $rows->sum('in'), 2), 'out' => round($out - $rows->sum('out'), 2)];

        // Less than a fils a property is rounding, not money.
        return abs($elsewhere['in']) + abs($elsewhere['out']) > 0.01 * max(1, $rows->count())
            ? [...$rows->all(), ['id' => null, 'name' => null, 'code' => null, ...$elsewhere]]
            : $rows->all();
    }

    /**
     * The months (`Y-m`) a statement charts: those of the period, or the
     * twelve ending with it when it is shorter.
     *
     * @param  array{from: ?string, to: ?string}  $period
     * @return list<string>
     */
    protected function statementMonths(array $period): array
    {
        $months = $period['from'] === null ? 0 : count($this->monthsOver($period['from'], $period['to']));

        return $this->monthsEndingWith($period['to'], max(12, $months));
    }
}
