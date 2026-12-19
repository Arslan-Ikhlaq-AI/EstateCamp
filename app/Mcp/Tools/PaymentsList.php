<?php

namespace App\Mcp\Tools;

use App\Http\Controllers\Concerns\ReadsCashFlow;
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

#[Name('payments_list')]
#[Description('Every payment that came in or was paid out, one by one: the day, from or to whom, for what, how (cash, bank transfer, cheque or card) and how much. Only money that has cleared. For totals, categories and profit, use income_report.')]
#[IsReadOnly]
class PaymentsList extends CompanyTool
{
    use ReadsCashFlow, ReadsPeriods;

    protected array $permissions = ['report_payments.view'];

    /**
     * @return array<string, Type>
     */
    public function schema(JsonSchema $schema): array
    {
        return [
            'search' => $schema->string()->description('Part of the name of who paid or was paid.'),
            'direction' => $schema->string()->enum(['in', 'out'])->description('in: received. out: paid by the company.'),
            'period' => $this->periodSchema($schema, 'this_month'),
            'property' => $schema->string()->description('The name or code of one property.'),
            'limit' => $schema->integer()->description('How many to list, 50 at most. The totals are always of all of them.'),
        ];
    }

    protected function answer(Company $company, User $user, Request $request): array
    {
        $search = mb_strtolower($this->search($request));
        $direction = $request->get('direction');
        $period = $this->period($request, 'this_month');
        $withSalaries = $user->can('salaries.view');
        $property = $this->property($company, $request->get('property'));

        $ledger = $this->wherePeriod($this->cashLedger($company, $withSalaries, $property?->id), 'date', $period)
            ->when($search !== '', fn (QueryBuilder $query) => $query->whereRaw('lower(party) like ?', ["%{$search}%"]))
            ->when(in_array($direction, ['in', 'out'], true), fn (QueryBuilder $query) => $query->where('direction', $direction));

        $totals = (clone $ledger)->groupBy('direction')->selectRaw('direction, count(*) as aggregate, sum(amount) as total')->get();
        $payments = (clone $ledger)->orderByDesc('date')->orderByDesc('record_id')->limit($this->limit($request))->get();

        return [
            'currency' => $company->default_currency,
            'period' => ['from' => $period['from'], 'to' => $period['to']],
            'salariesLeftOut' => ! $withSalaries,
            'totals' => $totals->mapWithKeys(fn (object $row) => [$row->direction => ['count' => (int) $row->aggregate, 'amount' => round((float) $row->total, 2)]])->all(),
            'listed' => $payments->count(),
            'listedAmount' => $payments->groupBy('direction')->map(fn (Collection $group) => round((float) $group->sum('amount'), 2))->all(),
            'payments' => $payments->map(fn (object $row) => [
                'date' => substr((string) $row->date, 0, 10),
                'direction' => $row->direction,
                'for' => $row->category,
                'party' => $row->party,
                'method' => $row->method,
                'amount' => round((float) $row->amount, 2),
            ])->all(),
            'page' => route('reports.payments', absolute: false),
        ];
    }
}
