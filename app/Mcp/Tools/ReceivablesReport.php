<?php

namespace App\Mcp\Tools;

use App\Http\Controllers\Concerns\AgesReceivables;
use App\Models\Company;
use App\Models\User;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\JsonSchema\Types\Type;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Laravel\Mcp\Request;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('receivables_report')]
#[Description('What clients and individual tenants owe the company today: unpaid contract invoices and rent in arrears, by who owes it and for how long it has been due. Use it for "who owes us money" and late payers.')]
#[IsReadOnly]
class ReceivablesReport extends CompanyTool
{
    use AgesReceivables;

    protected array $permissions = ['report_receivables.view'];

    /**
     * @return array<string, Type>
     */
    public function schema(JsonSchema $schema): array
    {
        return [
            'limit' => $schema->integer()->description('How many of those owing the most to list, 50 at most. The totals are always of everyone.'),
        ];
    }

    protected function answer(Company $company, User $user, Request $request): array
    {
        $invoices = $this->openInvoices($company);
        $rent = $this->rentArrears($company);
        $owed = $invoices
            ->map(fn (array $invoice) => ['id' => $invoice['clientId'], 'name' => $invoice['client'], 'amounts' => [$invoice['bucket'] => $invoice['balance']], 'due' => $invoice['dueDate']])
            ->concat($rent->map(fn (array $rental) => ['id' => $rental['clientId'], 'name' => $rental['client'], 'amounts' => $rental['buckets'], 'due' => $rental['dueSince']]));
        $parties = $owed
            ->groupBy('id')
            ->map(fn (Collection $entries) => [
                'name' => $entries->first()['name'],
                'owes' => round($entries->sum(fn (array $entry) => array_sum($entry['amounts'])), 2),
                'byAge' => array_filter($this->byAge($entries)),
                'oldestDueOn' => $entries->min('due'),
            ])
            ->sortByDesc('owes')
            ->values();

        $mostOwed = $parties->take($this->limit($request));

        return [
            'currency' => $company->default_currency,
            'asOf' => today()->toDateString(),
            'ages' => 'current is not due yet; the others are days past due',
            'totalsAreOf' => "all {$parties->count()} who owe, not only the ones listed",
            'totals' => $this->receivableTotals($company),
            'byAge' => $this->byAge($owed),
            'owing' => $parties->count(),
            'listed' => $mostOwed->count(),
            'listedOwe' => round($mostOwed->sum('owes'), 2),
            'mostOwed' => $mostOwed->all(),
            'page' => route('reports.receivables', absolute: false),
        ];
    }

    /**
     * @param  Collection<int, array{amounts: array<string, float>}>  $entries
     * @return array<string, float>
     */
    private function byAge(Collection $entries): array
    {
        return Arr::mapWithKeys(self::AGING_BUCKETS, fn (string $bucket) => [$bucket => round($entries->sum(fn (array $entry) => $entry['amounts'][$bucket] ?? 0), 2)]);
    }
}
