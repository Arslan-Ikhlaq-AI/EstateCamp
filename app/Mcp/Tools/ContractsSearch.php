<?php

namespace App\Mcp\Tools;

use App\Http\Controllers\ContractController;
use App\Models\Company;
use App\Models\Contract;
use App\Models\User;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\JsonSchema\Types\Type;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Laravel\Mcp\Request;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('contracts_search')]
#[Description('Client (tenant) contracts: who rents, how many units and people, the monthly rent, the start and end dates, the days left and what is unpaid on their invoices. Use it for contracts ending soon, or to look one up. Short-term rentals and contracts with landlords are not in it.')]
#[IsReadOnly]
class ContractsSearch extends CompanyTool
{
    protected array $permissions = ['contracts.view'];

    /**
     * @return array<string, Type>
     */
    public function schema(JsonSchema $schema): array
    {
        return [
            'search' => $schema->string()->description('Part of the client\'s name, the contract number or the Ejari number.'),
            'status' => $schema->string()->enum(Contract::STATUSES)->description('Leave it out for every status.'),
            'ending_within_days' => $schema->integer()->description('Only running contracts that end within this many days, such as 60.'),
            'property' => $schema->string()->description('The name or code of one property the contract rents at.'),
            'limit' => $schema->integer()->description('How many to list, 50 at most. The totals are always of all of them.'),
        ];
    }

    protected function answer(Company $company, User $user, Request $request): array
    {
        $search = $this->search($request);
        $status = $request->get('status');
        $days = $request->integer('ending_within_days');
        $property = $this->property($company, $request->get('property'));

        $contracts = $company->contracts()
            ->when($search !== '', fn (Builder $query) => $query->where(fn (Builder $query) => $query
                ->whereLike('contracts.contract_number', "%{$search}%")
                ->orWhereLike('contracts.ejari_number', "%{$search}%")
                ->orWhereHas('client', fn (Builder $clients) => $clients->whereLike('name', "%{$search}%"))))
            ->when(in_array($status, Contract::STATUSES, true), fn (Builder $query) => $query->where('contracts.status', $status))
            ->when($days > 0, fn (Builder $query) => $query->where('contracts.status', 'active')->whereDate('end_date', '>=', today())->whereDate('end_date', '<=', today()->addDays($days)))
            ->when($property, fn (Builder $query) => $query->whereHas('lines', fn (Builder $lines) => $lines->where('property_id', $property->id)))
            ->with(['client:id,name,client_type', 'lines.property:id,name'])
            ->withSum(['invoices as balance' => fn (Builder $invoices) => $invoices->whereNot('status', 'void')], DB::raw('total - amount_paid'))
            ->orderByRaw("case status when 'active' then 0 when 'draft' then 1 else 2 end")
            ->orderBy('end_date')
            ->orderBy('contracts.id')
            ->get();
        $listed = $contracts->take($this->limit($request));

        return [
            'currency' => $company->default_currency,
            'total' => $contracts->count(),
            'listed' => $listed->count(),
            'listedMonthlyRent' => round($listed->sum(fn (Contract $contract) => $contract->monthlyValue()), 2),
            'totalMonthlyRent' => round($contracts->sum(fn (Contract $contract) => $contract->monthlyValue()), 2),
            'totalPeople' => (int) $contracts->sum('people_count'),
            'contracts' => $listed->map(fn (Contract $contract) => [
                ...Arr::except(ContractController::listDetails($contract), ['id', 'client', 'balance', 'monthlyValue']),
                'client' => $contract->client?->name,
                'properties' => $contract->lines->pluck('property.name')->unique()->filter()->values()->all(),
                'monthlyRent' => $contract->monthlyValue(),
                'unpaidOnInvoices' => round((float) $contract->balance, 2),
                'page' => route('contracts.show', $contract, absolute: false),
            ])->values()->all(),
        ];
    }
}
