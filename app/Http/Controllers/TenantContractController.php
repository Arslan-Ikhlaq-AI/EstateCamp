<?php

namespace App\Http\Controllers;

use App\Models\Cheque;
use App\Models\Client;
use App\Models\Contract;
use App\Models\ContractDocument;
use App\Models\ContractLine;
use App\Models\Property;
use App\Models\RoomRental;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Every client renting in a property, with their contracts there: each
 * contract's terms, the rooms, shops and apartments it holds here, its
 * documents and every cheque with where it stands; and beside them the
 * short-term rentals of its rooms.
 */
class TenantContractController extends Controller
{
    /**
     * Show the property's clients, each with their contracts (running and
     * draft ones first, then past ones), and figures for the property as a
     * whole. What a contract rents, its monthly value and its people count
     * this property only; its cheques, documents and invoices cover
     * the whole contract. The short-term rentals come only to those who
     * may see rentals.
     */
    public function show(Request $request, Property $property): Response
    {
        $this->ensureSameCompany($request, $property);

        $property->load(['company:id,default_currency', 'propertyType:id,name,slug']);
        $here = fn (Builder|HasMany $lines) => $lines->where('contract_lines.property_id', $property->id);
        $contracts = Contract::query()
            ->whereHas('lines', $here)
            ->with([
                'client' => fn (BelongsTo $client) => $client->withTrashed(),
                'lines' => fn (HasMany $lines) => $here($lines)
                    ->with(['property:id,name,code', 'room:id,room_number,capacity,block,floor_number', 'apartment:id,apartment_number', 'shop:id,shop_number'])
                    ->orderBy('id'),
                'documents' => fn (HasMany $documents) => $documents->orderBy('id'),
                'renewedFrom:id,contract_number',
                ...ContractNoticeController::relations(),
                'cheques' => fn (MorphMany $cheques) => $cheques
                    ->with([
                        'chequeStatus:id,name,slug,color,stage',
                        'replacement:id,replaces_id',
                        'payment:id,cheque_id,payment_number',
                        'rentalPayment:id,cheque_id,receipt_number,status',
                        ...ChequeController::historyRelations(),
                    ])
                    ->orderByRaw("case when purpose = 'security_deposit' then 0 else 1 end")
                    ->orderBy('sequence')
                    ->orderBy('id'),
            ])
            ->withSum(['invoices as invoiced' => fn (Builder $invoices) => $invoices->whereNot('status', 'void')], 'total')
            ->withSum(['invoices as balance' => fn (Builder $invoices) => $invoices->whereNot('status', 'void')], DB::raw('total - amount_paid'))
            ->orderByRaw("case status when 'active' then 0 when 'draft' then 1 else 2 end")
            ->orderByDesc('start_date')
            ->orderByDesc('id')
            ->get()
            ->each(fn (Contract $contract) => $contract->cheques->each(fn (Cheque $cheque) => $cheque->setRelation('chequeable', $contract)));
        $otherProperties = ContractLine::query()
            ->whereIn('contract_id', $contracts->modelKeys())
            ->where('property_id', '!=', $property->id)
            ->toBase()
            ->groupBy('contract_id')
            ->selectRaw('contract_id, count(distinct property_id) as properties')
            ->pluck('properties', 'contract_id');
        $live = $contracts->filter(fn (Contract $contract) => $contract->isEditable());

        return Inertia::render('Properties/TenantContracts', [
            'currency' => $property->company->default_currency,
            'property' => [
                'id' => $property->id,
                'name' => $property->name,
                'code' => $property->code,
                'type' => $property->propertyType?->name,
                'typeSlug' => $property->propertyType?->slug,
                'area' => $property->area,
                'city' => $property->city,
            ],
            'clients' => $contracts
                ->groupBy('client_id')
                ->map(fn (Collection $clientContracts) => $this->clientDetails($clientContracts, $otherProperties))
                ->sortBy([['liveContracts', 'desc'], ['monthly', 'desc'], ['name', 'asc']])
                ->values()
                ->all(),
            'summary' => [
                'clients' => $live->pluck('client_id')->unique()->count(),
                'contracts' => array_combine(Contract::STATUSES, array_map(fn (string $status) => $contracts->where('status', $status)->count(), Contract::STATUSES)),
                'units' => $this->unitTotals($this->heldLines($live)),
                'monthly' => round($live->sum(fn (Contract $contract) => $contract->monthlyValue()), 2),
                'deposits' => round((float) $live->sum('security_deposit'), 2),
                'invoiced' => round((float) $contracts->sum('invoiced'), 2),
                'balance' => round((float) $contracts->sum('balance'), 2),
                'cheques' => self::chequeSummary($contracts->flatMap->cheques),
            ],
            'rentals' => Gate::allows('rentals.view') ? $this->shortTermRentals($property) : null,
            'chequeStatuses' => ChequeController::statusOptions(),
            'banks' => ChequeController::knownBanks($property->company),
        ]);
    }

    /**
     * Every short-term rental of the property's rooms, running ones first
     * and the latest first among them, each with where its rent stands.
     *
     * @return list<array<string, mixed>>
     */
    private function shortTermRentals(Property $property): array
    {
        return RoomRental::query()
            ->where('property_id', $property->id)
            ->with(RoomRentalController::listRelations())
            ->withSum(['payments as rent_paid' => fn (Builder $payments) => $payments->where('status', 'cleared')->where('purpose', 'rent')], 'amount')
            ->orderByRaw("case status when 'active' then 0 else 1 end")
            ->orderByDesc('start_date')
            ->orderByDesc('id')
            ->get()
            ->map(fn (RoomRental $rental) => RoomRentalController::listDetails($rental, $rental->rentStanding()))
            ->all();
    }

    /**
     * A client with how to reach them, what their running and draft
     * contracts hold here now, and each of their contracts in full.
     *
     * @param  Collection<int, Contract>  $contracts
     * @param  Collection<int, int>  $otherProperties
     * @return array<string, mixed>
     */
    private function clientDetails(Collection $contracts, Collection $otherProperties): array
    {
        /** @var Client $client */
        $client = $contracts->first()->client;
        $live = $contracts->filter(fn (Contract $contract) => $contract->isEditable());

        return [
            'id' => $client->id,
            'name' => $client->name,
            'type' => $client->client_type,
            'status' => $client->status,
            'contactPerson' => $client->contact_person_name,
            'phone' => $client->phone,
            'email' => $client->email,
            'tradeLicenseNumber' => $client->trade_license_number,
            'taxRegistrationNumber' => $client->tax_registration_number,
            'idType' => $client->id_type,
            'idNumber' => $client->id_number,
            'nationality' => $client->nationality,
            'address' => $client->address,
            'liveContracts' => $live->count(),
            'units' => $this->unitTotals($this->heldLines($live)),
            'monthly' => round($live->sum(fn (Contract $contract) => $contract->monthlyValue()), 2),
            'balance' => round((float) $contracts->sum('balance'), 2),
            'contracts' => $contracts->map(fn (Contract $contract) => $this->contractDetails($contract, (int) $otherProperties->get($contract->id, 0)))->values()->all(),
        ];
    }

    /**
     * A contract with its terms, the units it rents here, its documents and
     * its cheques. `otherProperties` counts the other properties it rents in.
     *
     * @return array<string, mixed>
     */
    private function contractDetails(Contract $contract, int $otherProperties): array
    {
        return [
            ...ContractController::listDetails($contract),
            'notice' => ContractNoticeController::ofContract($contract),
            'people' => $otherProperties === 0 ? $contract->people_count : $contract->peopleAt($contract->lines->first()->property_id),
            'ejariNumber' => $contract->ejari_number,
            'paymentTermsDays' => $contract->payment_terms_days,
            'securityDeposit' => $contract->security_deposit === null ? null : (float) $contract->security_deposit,
            'signedOn' => $contract->signed_on?->toDateString(),
            'terminatedOn' => $contract->terminated_on?->toDateString(),
            'terminationReason' => $contract->termination_reason,
            'notes' => $contract->notes,
            'renewedFrom' => $contract->renewedFrom ? ['id' => $contract->renewedFrom->id, 'number' => $contract->renewedFrom->contract_number] : null,
            'otherProperties' => $otherProperties,
            'holds' => $this->unitTotals($contract->lines),
            'invoiced' => round((float) $contract->invoiced, 2),
            'lines' => $contract->lines->map(fn (ContractLine $line) => [
                ...ContractController::lineDetails($line),
                'capacity' => $line->capacity(),
            ])->all(),
            'documents' => $contract->documents->map(fn (ContractDocument $document) => ContractController::documentDetails($document))->all(),
            'cheques' => $contract->cheques->map(fn (Cheque $cheque) => ChequeController::details($cheque))->all(),
            'chequeSummary' => self::chequeSummary($contract->cheques),
        ];
    }

    /**
     * The lines of running and draft contracts that have not ended yet: what
     * the clients hold now or have booked.
     *
     * @param  Collection<int, Contract>  $contracts
     * @return Collection<int, ContractLine>
     */
    private function heldLines(Collection $contracts): Collection
    {
        return $contracts->flatMap->lines->filter(fn (ContractLine $line) => $line->end_date->gte(today()))->values();
    }

    /**
     * How many rooms, shops and apartments the lines rent, and how many
     * people the rooms sleep.
     *
     * @param  Collection<int, ContractLine>  $lines
     * @return array{rooms: int, capacity: int, shops: int, apartments: int}
     */
    private function unitTotals(Collection $lines): array
    {
        return [
            'rooms' => $lines->where('unit_type', 'room')->pluck('room_id')->unique()->count(),
            'capacity' => (int) $lines->sum(fn (ContractLine $line) => $line->capacity()),
            'shops' => $lines->where('unit_type', 'shop')->count(),
            'apartments' => $lines->where('unit_type', 'apartment')->count(),
        ];
    }

    /**
     * How many cheques are in each shown status (pending, approved,
     * bounced, cancelled) and what they come to, and those past their date
     * and still pending.
     *
     * @param  Collection<int, Cheque>  $cheques
     * @return array{stages: array<string, array{count: int, amount: float}>, overdue: array{count: int, amount: float}}
     */
    public static function chequeSummary(Collection $cheques): array
    {
        $figures = fn (Collection $some) => ['count' => $some->count(), 'amount' => round((float) $some->sum('amount'), 2)];

        return [
            'stages' => array_combine(Cheque::SHOWN_STATUSES, array_map(fn (string $shown) => $figures($cheques->whereIn('status', Cheque::stagesShownAs([$shown]))), Cheque::SHOWN_STATUSES)),
            'overdue' => $figures($cheques->filter(fn (Cheque $cheque) => $cheque->isOverdue())),
        ];
    }
}
