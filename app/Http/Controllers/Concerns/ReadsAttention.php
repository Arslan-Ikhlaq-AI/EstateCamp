<?php

namespace App\Http\Controllers\Concerns;

use App\Http\Controllers\DashboardController;
use App\Http\Controllers\MaintenanceContractController;
use App\Models\Cheque;
use App\Models\Company;
use App\Models\Contract;
use App\Models\HeadLease;
use App\Models\MaintenanceContract;
use App\Models\Property;
use App\Models\RoomRental;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Support\Collection;

/**
 * The cheques and the contracts that need someone to act, for the
 * dashboard's "Needs attention" section, the most urgent first. Each says
 * what to do about it (`action`) and how urgent it is (`severity`):
 * critical is late or nearly so, warning is soon and info is coming up. The
 * section's third column, everything else, is the header's notifications.
 */
trait ReadsAttention
{
    use ChecksPropertyCompliance;

    /**
     * The cheques and contracts needing attention; null for a list the user
     * may not open.
     *
     * @param  Collection<int, Property>  $properties
     * @return array{cheques: array<string, mixed>|null, contracts: array<string, mixed>|null}
     */
    protected function attention(Company $company, User $user, Collection $properties): array
    {
        return [
            'cheques' => $user->can('cheques.view') ? $this->chequesNeedingAttention($company, $user) : null,
            'contracts' => $this->contractsNeedingAttention($user, $properties),
        ];
    }

    /**
     * Cheques still not cashed whose date has passed or comes within
     * CHEQUE_LOOKAHEAD_DAYS, and bounced ones without a replacement. A
     * landlord's cheques are for super admins only, as in the register. The
     * counts cover every such cheque, the items the first ATTENTION_ITEMS.
     *
     * @return array{counts: array{critical: int, warning: int, info: int}, items: list<array<string, mixed>>}
     */
    private function chequesNeedingAttention(Company $company, User $user): array
    {
        $today = CarbonImmutable::today();
        $soon = $today->addDays(DashboardController::CHEQUE_SOON_DAYS);
        $bounced = fn (Builder $query) => $query->where('status', 'bounced')->whereDoesntHave('replacement');
        $cheques = fn (): HasMany => $company->cheques()
            ->whereHasMorph('chequeable', [Contract::class, RoomRental::class, MaintenanceContract::class, ...($user->hasFullAccess() ? [HeadLease::class] : [])]);
        $dated = fn (Builder $query, ?CarbonImmutable $from, CarbonImmutable $to) => $query->open()
            ->when($from, fn (Builder $query) => $query->whereDate('cheque_date', '>=', $from))
            ->whereDate('cheque_date', '<=', $to);

        $until = $today->addDays(DashboardController::CHEQUE_LOOKAHEAD_DAYS);
        $yesterday = $today->subDay();

        return [
            'counts' => [
                'critical' => $cheques()->where(fn (Builder $query) => $query->where($bounced)->orWhere(fn (Builder $query) => $dated($query, null, $yesterday)))->count(),
                'warning' => $cheques()->where(fn (Builder $query) => $dated($query, $today, $soon))->count(),
                'info' => $cheques()->where(fn (Builder $query) => $dated($query, $soon->addDay(), $until))->count(),
            ],
            'items' => $cheques()
                ->where(fn (Builder $query) => $query->where($bounced)->orWhere(fn (Builder $query) => $dated($query, null, $until)))
                ->with(['chequeable' => fn (MorphTo $morph) => $morph->morphWith([
                    Contract::class => ['client:id,name'],
                    RoomRental::class => ['client:id,name'],
                    HeadLease::class => ['landlord:id,name'],
                ])])
                ->orderByRaw("case when status = 'bounced' then 0 else 1 end")
                ->orderBy('cheque_date')
                ->orderBy('id')
                ->limit(DashboardController::ATTENTION_ITEMS)
                ->get()
                ->map(function (Cheque $cheque) use ($today, $soon): array {
                    $isBounced = $cheque->status === 'bounced';
                    $since = $isBounced ? ($cheque->bounced_on ?? $cheque->cheque_date) : $cheque->cheque_date;

                    return [
                        'id' => "cheque-{$cheque->id}",
                        'action' => $this->chequeAction($cheque),
                        'severity' => match (true) {
                            $isBounced, $cheque->cheque_date->lt($today) => 'critical',
                            $cheque->cheque_date->lte($soon) => 'warning',
                            default => 'info',
                        },
                        'direction' => $cheque->direction,
                        'isBounced' => $isBounced,
                        'number' => $cheque->cheque_number,
                        'sequence' => $cheque->sequence,
                        'amount' => (float) $cheque->amount,
                        'days' => (int) $today->diffInDays($since, false),
                        ...$this->chequeAgreement($cheque->chequeable),
                    ];
                })
                ->all(),
        ];
    }

    /**
     * What has to happen next for the cheque's money to move.
     */
    private function chequeAction(Cheque $cheque): string
    {
        $isFromClient = $cheque->direction === 'received';

        return match ($cheque->status) {
            'bounced' => $isFromClient ? 'get_new_cheque' : 'write_new_cheque',
            'pending' => $isFromClient ? 'collect_cheque' : 'write_cheque',
            'received' => 'submit_to_bank',
            'deposited' => 'approve_when_cashed',
            default => $cheque->cheque_date->isFuture() ? 'keep_funds_ready' : 'mark_paid_out',
        };
    }

    /**
     * Who the cheque is from or to, the agreement it is under and its page.
     *
     * @return array{party: ?string, agreement: string, url: string}
     */
    private function chequeAgreement(Contract|RoomRental|HeadLease|MaintenanceContract $agreement): array
    {
        return match (true) {
            $agreement instanceof Contract => ['party' => $agreement->client?->name, 'agreement' => $agreement->contract_number, 'url' => route('contracts.show', $agreement->id)],
            $agreement instanceof RoomRental => ['party' => $agreement->client?->name, 'agreement' => $agreement->rental_number, 'url' => route('rentals.show', $agreement->id)],
            $agreement instanceof HeadLease => ['party' => $agreement->landlord?->name, 'agreement' => $agreement->lease_number, 'url' => route('head-leases.show', $agreement->id)],
            default => ['party' => $agreement->vendor_name, 'agreement' => $agreement->contract_number, 'url' => route(MaintenanceContractController::routeName($agreement->service, 'show'), $agreement->id)],
        };
    }

    /**
     * The clients' contracts, the landlords' leases and the maintenance
     * contracts that end within CONTRACT_LOOKAHEAD_DAYS or have ended, with
     * nothing after them yet (see ChecksPropertyCompliance), of the kinds the
     * user may open; null when that is none of them.
     *
     * What ended over ENDED_CONTRACT_DAYS ago is left out for a client, who
     * has moved out by then, and at a property no longer in use. A lease or
     * a maintenance contract missing at a property in use stays.
     *
     * @param  Collection<int, Property>  $properties
     * @return array{counts: array{critical: int, warning: int, info: int}, items: list<array<string, mixed>>}|null
     */
    private function contractsNeedingAttention(User $user, Collection $properties): ?array
    {
        $services = array_filter(MaintenanceContract::SERVICES, fn (string $service) => $user->can("amc_{$service}.view"));

        if (! $user->can('contracts.view') && ! $user->can('head_leases.view') && $services === []) {
            return null;
        }

        $today = CarbonImmutable::today();
        $until = $today->addDays(DashboardController::CONTRACT_LOOKAHEAD_DAYS);
        $longEnded = $today->subDays(DashboardController::ENDED_CONTRACT_DAYS);
        $propertyIds = $properties->modelKeys();
        $byId = $properties->loadMissing('landlord:id,name')->keyBy('id');

        $items = collect([
            ...($user->can('contracts.view') ? $this->contractDeadlines($propertyIds) : []),
            ...($user->can('head_leases.view') ? $this->leaseDeadlines($properties) : []),
            ...($services === [] ? [] : array_filter($this->maintenanceDeadlines($propertyIds), fn (array $deadline) => in_array($deadline['service'], $services, true))),
        ])
            ->filter(fn (array $deadline) => $deadline['date']->lte($until))
            ->reject(fn (array $deadline) => $deadline['date']->lt($longEnded) && ($deadline['kind'] === 'contract' || $byId[$deadline['property']]->status === 'inactive'))
            // A contract renting in several properties is listed once, with all of them.
            ->groupBy(fn (array $deadline) => $deadline['kind'].'-'.($deadline['id'] ?? "property-{$deadline['property']}"))
            ->map(function (Collection $held, string $key) use ($today, $byId): array {
                $deadline = $held->first();
                $days = (int) $today->diffInDays($deadline['date'], false);

                return [
                    'id' => $key,
                    'kind' => $deadline['kind'],
                    'service' => $deadline['service'] ?? null,
                    'action' => match (true) {
                        $days <= DashboardController::CONTRACT_URGENT_DAYS => 'renew_now',
                        $days <= DashboardController::CONTRACT_SOON_DAYS => 'renew_soon',
                        default => 'plan_renewal',
                    },
                    'severity' => match (true) {
                        $days <= DashboardController::CONTRACT_URGENT_DAYS => 'critical',
                        $days <= DashboardController::CONTRACT_SOON_DAYS => 'warning',
                        default => 'info',
                    },
                    'number' => $deadline['name'],
                    'party' => match ($deadline['kind']) {
                        'contract' => $deadline['client'],
                        'lease' => $byId[$deadline['property']]->landlord?->name,
                        default => $deadline['vendor'],
                    },
                    'properties' => $held->map(fn (array $one) => $byId[$one['property']]->name)->unique()->values()->all(),
                    'days' => $days,
                    'url' => match (true) {
                        $deadline['id'] === null => route('properties.show', $deadline['property']),
                        $deadline['kind'] === 'contract' => route('contracts.show', $deadline['id']),
                        $deadline['kind'] === 'lease' => route('head-leases.show', $deadline['id']),
                        default => route(MaintenanceContractController::routeName($deadline['service'], 'show'), $deadline['id']),
                    },
                ];
            })
            ->sortBy('days')
            ->values();

        $count = fn (string $severity) => $items->where('severity', $severity)->count();

        return [
            'counts' => ['critical' => $count('critical'), 'warning' => $count('warning'), 'info' => $count('info')],
            'items' => $items->all(),
        ];
    }
}
