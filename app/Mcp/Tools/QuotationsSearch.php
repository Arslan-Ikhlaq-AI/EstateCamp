<?php

namespace App\Mcp\Tools;

use App\Models\Company;
use App\Models\Quotation;
use App\Models\User;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\JsonSchema\Types\Type;
use Laravel\Mcp\Request;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('quotations_search')]
#[Description('Quotations written for landlords and companies: the name, who it is for, whether it is a draft or was sent, when it was last sent, and how many times it was sent and opened.')]
#[IsReadOnly]
class QuotationsSearch extends CompanyTool
{
    protected array $permissions = ['quotations.view'];

    /**
     * @return array<string, Type>
     */
    public function schema(JsonSchema $schema): array
    {
        return [
            'search' => $schema->string()->description('Part of the quotation\'s name or number, or who it is for.'),
            'status' => $schema->string()->enum(Quotation::STATUSES),
            'limit' => $schema->integer()->description('How many to list, 50 at most.'),
        ];
    }

    protected function answer(Company $company, User $user, Request $request): array
    {
        $search = $this->search($request);
        $status = $request->get('status');
        $query = $company->quotations()
            ->where(fn (Builder $query) => $this->whereHolds($query, ['name', 'quotation_number', 'recipient_name'], $search))
            ->when(in_array($status, Quotation::STATUSES, true), fn (Builder $query) => $query->where('status', $status));
        $total = (clone $query)->count();
        $quotations = $query->with('type:id,name')->withCount('sends')->withSum('sends as opens', 'open_count')->latest('updated_at')->limit($this->limit($request))->get();

        return [
            'total' => $total,
            'listed' => $quotations->count(),
            'quotations' => $quotations->map(fn (Quotation $quotation) => [
                'number' => $quotation->quotation_number,
                'name' => $quotation->name,
                'type' => $quotation->type?->name,
                'for' => $quotation->recipient_name,
                'status' => $quotation->status,
                'lastSentOn' => $quotation->last_sent_at?->toDateString(),
                'timesSent' => $quotation->sends_count,
                'timesOpened' => (int) $quotation->opens,
                'page' => route('quotations.show', $quotation, absolute: false),
            ])->all(),
        ];
    }
}
