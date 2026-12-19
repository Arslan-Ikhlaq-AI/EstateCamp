<?php

namespace App\Mcp\Tools;

use App\Http\Controllers\ChequeController;
use App\Mcp\Tools\Concerns\ReadsPeriods;
use App\Models\Cheque;
use App\Models\Company;
use App\Models\Contract;
use App\Models\HeadLease;
use App\Models\MaintenanceContract;
use App\Models\RoomRental;
use App\Models\User;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\JsonSchema\Types\Type;
use Illuminate\Support\Collection;
use Laravel\Mcp\Request;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('cheques_list')]
#[Description('Cheques: those received from clients and those issued to landlords and contractors, with who, the date on it, the amount, the bank and where it stands (pending, collected, at the bank, cleared, bounced or cancelled). Use it for cheques due, overdue or bounced.')]
#[IsReadOnly]
class ChequesList extends CompanyTool
{
    use ReadsPeriods;

    protected array $permissions = ['cheques.view'];

    /**
     * @return array<string, Type>
     */
    public function schema(JsonSchema $schema): array
    {
        return [
            'search' => $schema->string()->description('Part of the cheque number, the bank, or the client\'s, landlord\'s or contractor\'s name.'),
            'direction' => $schema->string()->enum(Cheque::DIRECTIONS)->description('received: from clients. issued: paid out by the company.'),
            'status' => $schema->string()->enum(Cheque::SHOWN_STATUSES)->description('received means collected from the client, deposited means at the bank, cleared means paid.'),
            'overdue' => $schema->boolean()->description('Only cheques whose date has passed and that are not settled yet.'),
            'period' => $this->periodSchema($schema, 'all')->title('The date on the cheque'),
            'limit' => $schema->integer()->description('How many to list, 50 at most. The totals are always of all of them.'),
        ];
    }

    protected function answer(Company $company, User $user, Request $request): array
    {
        $search = $this->search($request);
        $period = $this->period($request, 'all');
        $status = $request->get('status');
        $direction = $request->get('direction');
        $hasClient = fn (Builder $agreements) => $agreements->whereHas('client', fn (Builder $clients) => $clients->whereLike('name', "%{$search}%"));

        $query = $this->wherePeriod($company->cheques(), 'cheque_date', $period)
            // Landlords' head lease cheques are for super admins only, as on the cheques page.
            ->when(! $user->hasFullAccess(), fn (Builder $query) => $query->whereNot('chequeable_type', (new HeadLease)->getMorphClass()))
            ->when($search !== '', fn (Builder $query) => $query->where(fn (Builder $query) => $query
                ->whereLike('cheque_number', "%{$search}%")
                ->orWhereLike('bank_name', "%{$search}%")
                ->orWhereHasMorph('chequeable', [Contract::class, RoomRental::class], $hasClient)
                ->orWhereHasMorph('chequeable', [HeadLease::class], fn (Builder $leases) => $leases->whereHas('landlord', fn (Builder $landlords) => $landlords->whereLike('name', "%{$search}%")))
                ->orWhereHasMorph('chequeable', [MaintenanceContract::class], fn (Builder $contracts) => $contracts->whereLike('vendor_name', "%{$search}%"))))
            ->when(in_array($direction, Cheque::DIRECTIONS, true), fn (Builder $query) => $query->where('direction', $direction))
            ->when(in_array($status, Cheque::SHOWN_STATUSES, true), fn (Builder $query) => $query->whereIn('status', Cheque::stagesShownAs([$status])))
            ->when($request->boolean('overdue'), fn (Builder $query) => $query->open()->whereDate('cheque_date', '<', today()));

        $totals = (clone $query)->toBase()->groupBy('direction')->selectRaw('direction, count(*) as aggregate, sum(amount) as total')->get();
        $cheques = $query->with(ChequeController::detailRelations())->orderBy('cheque_date')->orderBy('id')->limit($this->limit($request))->get();

        return [
            'currency' => $company->default_currency,
            'period' => ['from' => $period['from'], 'to' => $period['to']],
            'totals' => $totals->mapWithKeys(fn (object $row) => [$row->direction => ['count' => (int) $row->aggregate, 'amount' => round((float) $row->total, 2)]])->all(),
            'listed' => $cheques->count(),
            'listedAmount' => $cheques->groupBy('direction')->map(fn (Collection $group) => round((float) $group->sum('amount'), 2))->all(),
            'landlordChequesLeftOut' => ! $user->hasFullAccess(),
            'cheques' => $cheques->map(function (Cheque $cheque) {
                $details = ChequeController::details($cheque);

                return [
                    'direction' => $details['direction'],
                    'party' => $details['party']['name'] ?? null,
                    'agreement' => $details['agreement']['number'] ?? null,
                    'purpose' => $details['purpose'],
                    'date' => $details['chequeDate'],
                    'amount' => $details['amount'],
                    'number' => $details['chequeNumber'],
                    'bank' => $details['bankName'],
                    'status' => $details['chequeStatus']['name'] ?? $details['status'],
                    'isOverdue' => $details['isOverdue'],
                    'bounceReason' => $details['bounceReason'],
                ];
            })->all(),
            'page' => route('cheques.index', absolute: false),
        ];
    }
}
