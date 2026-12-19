<?php

namespace App\Mcp\Tools;

use App\Http\Controllers\InvoiceController;
use App\Mcp\Tools\Concerns\ReadsPeriods;
use App\Models\Company;
use App\Models\Invoice;
use App\Models\User;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\JsonSchema\Types\Type;
use Laravel\Mcp\Request;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('invoices_list')]
#[Description('Invoices sent to clients: the number, who it is for, the issue and due dates, the total, what was paid and what is left. Use it to look up invoices or find overdue ones. For everything each client owes, use receivables_report.')]
#[IsReadOnly]
class InvoicesList extends CompanyTool
{
    use ReadsPeriods;

    protected array $permissions = ['invoices.view'];

    /**
     * @return array<string, Type>
     */
    public function schema(JsonSchema $schema): array
    {
        return [
            'search' => $schema->string()->description('Part of the client\'s name, the invoice number or the contract number.'),
            'status' => $schema->string()->enum(Invoice::STATUSES),
            'overdue' => $schema->boolean()->description('Only unpaid invoices whose due date has passed.'),
            'period' => $this->periodSchema($schema, 'all')->title('The day it was issued'),
            'limit' => $schema->integer()->description('How many to list, 50 at most. The totals are always of all of them.'),
        ];
    }

    protected function answer(Company $company, User $user, Request $request): array
    {
        $search = $this->search($request);
        $period = $this->period($request, 'all');
        $status = $request->get('status');

        $query = $this->wherePeriod($company->invoices(), 'issue_date', $period)
            ->when($search !== '', fn (Builder $query) => $query->where(fn (Builder $query) => $query
                ->whereLike('invoice_number', "%{$search}%")
                ->orWhereLike('bill_to', "%{$search}%")
                ->orWhereHas('client', fn (Builder $clients) => $clients->whereLike('name', "%{$search}%"))
                ->orWhereHas('contract', fn (Builder $contracts) => $contracts->whereLike('contract_number', "%{$search}%"))))
            ->when(in_array($status, Invoice::STATUSES, true), fn (Builder $query) => $query->where('status', $status), fn (Builder $query) => $query->whereNot('status', 'void'))
            ->when($request->boolean('overdue'), fn (Builder $query) => $query->whereIn('status', ['issued', 'partially_paid'])->whereDate('due_date', '<', today()));

        $totals = (clone $query)->toBase()->selectRaw('count(*) as aggregate, coalesce(sum(total), 0) as billed, coalesce(sum(amount_paid), 0) as paid')->first();
        $invoices = $query->with(InvoiceController::listRelations())->orderByDesc('issue_date')->orderByDesc('id')->limit($this->limit($request))->get();

        return [
            'currency' => $company->default_currency,
            'period' => ['from' => $period['from'], 'to' => $period['to']],
            'total' => (int) $totals->aggregate,
            'billed' => round((float) $totals->billed, 2),
            'paid' => round((float) $totals->paid, 2),
            'unpaid' => round((float) $totals->billed - (float) $totals->paid, 2),
            'listed' => $invoices->count(),
            'listedUnpaid' => round($invoices->sum(fn (Invoice $invoice) => $invoice->balance()), 2),
            'invoices' => $invoices->map(fn (Invoice $invoice) => [
                'number' => $invoice->invoice_number,
                'for' => $invoice->client?->name ?? $invoice->bill_to,
                'contract' => $invoice->contract?->contract_number,
                'kind' => $invoice->kind,
                'status' => $invoice->status,
                'isOverdue' => $invoice->isOverdue(),
                'issuedOn' => $invoice->issue_date->toDateString(),
                'dueOn' => $invoice->due_date->toDateString(),
                'total' => (float) $invoice->total,
                'paid' => (float) $invoice->amount_paid,
                'left' => $invoice->balance(),
                'page' => route('invoices.show', $invoice, absolute: false),
            ])->all(),
        ];
    }
}
