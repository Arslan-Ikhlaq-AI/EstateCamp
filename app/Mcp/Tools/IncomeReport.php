<?php

namespace App\Mcp\Tools;

use App\Http\Controllers\Concerns\FiltersReports;
use App\Http\Controllers\Concerns\ReadsIncomeStatement;
use App\Mcp\Tools\Concerns\ReadsPeriods;
use App\Models\Company;
use App\Models\User;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\JsonSchema\Types\Type;
use Illuminate\Support\Collection;
use Laravel\Mcp\Request;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('income_report')]
#[Description('Money that came in and was paid out over a period and the profit left, against the period before: by category and type, by month, by property, and who paid and was paid the most. Use it for income, expenses and profit, and to explain why they went up or down.')]
#[IsReadOnly]
class IncomeReport extends CompanyTool
{
    use FiltersReports, ReadsIncomeStatement, ReadsPeriods;

    protected array $permissions = ['report_income.view'];

    /**
     * @return array<string, Type>
     */
    public function schema(JsonSchema $schema): array
    {
        return [
            'period' => $this->periodSchema($schema, 'this_month'),
            'property' => $schema->string()->description('The name or code of one property. Leave it out for the whole company.'),
        ];
    }

    protected function answer(Company $company, User $user, Request $request): array
    {
        $withSalaries = $user->can('salaries.view');
        $property = $this->property($company, $request->get('property'));
        $period = $this->period($request, 'this_month');
        $previous = $this->previousPeriod($period);
        $ledger = fn () => $this->statementLedger($company, $withSalaries, $property?->id);
        $inPeriod = fn () => $this->wherePeriod($ledger(), 'date', $period);
        $totals = $this->moneyTotals($inPeriod());

        return [
            'currency' => $company->default_currency,
            'period' => ['from' => $period['from'], 'to' => $period['to']],
            'property' => $property?->name,
            'salariesLeftOut' => ! $withSalaries,
            'totals' => $totals,
            'lines' => $this->statementLines($inPeriod())->sortByDesc('amount')->values()->all(),
            'before' => $previous === null ? null : [
                'period' => $previous,
                'totals' => $this->moneyTotals($this->wherePeriod($ledger(), 'date', $previous)),
                'lines' => $this->statementLines($this->wherePeriod($ledger(), 'date', $previous))->sortByDesc('amount')->values()->all(),
            ],
            'byMonth' => $this->cashByMonth($ledger(), $this->statementMonths($period), $this->statementCategories($company, $withSalaries)),
            'byProperty' => $property !== null ? null : collect($this->propertyRows($this->propertyOptions($company), $this->ledgerByProperty($company, $inPeriod()), $totals['in'], $totals['out']))
                ->map(fn (array $row) => ['property' => $row['name'] ?? 'Not at one property', 'in' => $row['in'], 'out' => $row['out'], 'profit' => round($row['in'] - $row['out'], 2)])
                ->all(),
            'paidTheMost' => $this->cashByParty($inPeriod(), 'in', 5),
            'werePaidTheMost' => $this->cashByParty($inPeriod(), 'out', 5),
            'page' => route('reports.income', absolute: false),
        ];
    }

    /**
     * @return array{in: float, out: float, profit: float}
     */
    private function moneyTotals(QueryBuilder $ledger): array
    {
        /** @var Collection<string, mixed> $totals */
        $totals = $ledger->groupBy('direction')->selectRaw('direction, sum(amount) as total')->pluck('total', 'direction');
        [$in, $out] = [round((float) ($totals['in'] ?? 0), 2), round((float) ($totals['out'] ?? 0), 2)];

        return ['in' => $in, 'out' => $out, 'profit' => round($in - $out, 2)];
    }
}
