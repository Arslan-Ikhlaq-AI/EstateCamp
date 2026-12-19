<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\ListsRecords;
use App\Http\Requests\ContractRequest;
use App\Http\Requests\ContractTerminationRequest;
use App\Models\Apartment;
use App\Models\AssistantDraft;
use App\Models\Cheque;
use App\Models\Client;
use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractDocument;
use App\Models\ContractLine;
use App\Models\Invoice;
use App\Models\Property;
use App\Models\Room;
use App\Models\RoomRental;
use App\Models\Shop;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class ContractController extends Controller
{
    use ListsRecords;

    /**
     * Request fields saved by hand rather than mass assigned.
     */
    private const RELATION_FIELDS = ['client_mode', 'client_id', 'new_client', 'monthly_rent', 'lines', 'documents', 'vat_type', 'vat_percentage', 'vat_years'];

    /**
     * List the company's contracts with their value, what they rent and how many people live under them.
     */
    public function index(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Contracts/Index', ['company' => null]);
        }

        $filters = $this->listFilters($request, ['status' => Contract::STATUSES, 'types' => Client::TYPES]);
        $typeCounts = $this->filteredQuery($company, $filters, except: 'types')
            ->join('clients', 'clients.id', '=', 'contracts.client_id')
            ->toBase()
            ->groupBy('clients.client_type')
            ->selectRaw('clients.client_type as value, count(*) as aggregate')
            ->pluck('aggregate', 'value');

        return Inertia::render('Contracts/Index', [
            'company' => ['currency' => $company->default_currency],
            'filters' => $filters,
            'facets' => [
                'status' => $this->facetOptions(Contract::STATUSES, $this->countBy($this->filteredQuery($company, $filters, except: 'status'), 'status')),
                'types' => array_map(fn (string $type) => ['value' => $type, 'count' => (int) $typeCounts->get($type, 0)], Client::TYPES),
            ],
            'summary' => $this->summary($company),
            'contracts' => $this->filteredQuery($company, $filters)
                ->with(['client:id,name,client_type,email', 'lines.room:id,capacity', ...ContractNoticeController::relations()])
                ->withSum(['invoices as balance' => fn (Builder $invoices) => $invoices->whereNot('status', 'void')], DB::raw('total - amount_paid'))
                ->orderByRaw("case status when 'active' then 0 when 'draft' then 1 else 2 end")
                ->orderByDesc('start_date')
                ->orderByDesc('contracts.id')
                ->paginate($filters['perPage'])
                ->withQueryString()
                ->through(fn (Contract $contract) => [...self::listDetails($contract), 'notice' => ContractNoticeController::ofContract($contract)]),
        ]);
    }

    /**
     * Show the form for a new contract, with the client preselected when coming from one.
     */
    public function create(Request $request): Response
    {
        $company = $this->currentCompany($request);

        return Inertia::render('Contracts/Form', [
            'contract' => null,
            'clientId' => $request->integer('client') ?: null,
            // What ECScout filled in, when the form is opened from there.
            'prepared' => AssistantDraft::formFor($request, 'contract'),
            ...$this->formOptions($company),
        ]);
    }

    /**
     * Save a new contract with its lines and cheque schedule. It is active
     * at once, so its units are taken from its start date to its end date.
     */
    public function store(ContractRequest $request): RedirectResponse
    {
        $company = $this->currentCompany($request);

        $contract = DB::transaction(function () use ($request, $company) {
            $contract = new Contract($request->safe()->except(self::RELATION_FIELDS));
            $contract->forceFill([
                'company_id' => $company->id,
                'client_id' => $this->clientId($request, $company),
                'contract_number' => Contract::nextNumber($company->id, $request->date('start_date')),
                'status' => 'active',
                'signed_on' => $contract->signed_on ?? today(),
            ])->save();

            $this->syncLines($contract, $request->validated('lines'), (float) $request->validated('monthly_rent'));
            $contract->syncUnitStatuses();
            $this->syncDocuments($contract, $request);
            $contract->syncCheques($request->chequeEntries(), $request->user());
            $contract->syncCommission($request->commissionTerms(), $request->user());
            $contract->syncDeposit($request->depositTerms(), $request->user());
            $contract->syncVat($request->yearlyVatTerms(), $request->user());
            $contract->commission()->first()?->syncVat($request->vatTerms('commission_'), $request->user());

            return $contract;
        });

        return to_route('contracts.show', $contract)->with('success', "Contract {$contract->contract_number} is active. Its units are taken from {$contract->start_date->format('j M Y')}.");
    }

    /**
     * Show a contract with its lines, the individuals put on it and its
     * invoices.
     */
    public function show(Request $request, Contract $contract): Response
    {
        $this->ensureSameCompany($request, $contract);

        $user = $request->user();

        $contract->load([
            'client:id,name,client_type,email',
            'latestNotice.sender:id,name',
            'latestNotice.recorder:id,name',
            'lines' => fn (HasMany $lines) => $lines->orderBy('id'),
            'lines.property:id,name,code',
            'lines.room:id,room_number,capacity,block,floor_number',
            'lines.apartment:id,apartment_number',
            'lines.shop:id,shop_number',
            'renewedFrom:id,contract_number',
            'renewal:id,renewed_from_id,contract_number',
            'documents' => fn (HasMany $documents) => $documents->orderBy('id'),
        ]);
        $invoices = $contract->invoices()->orderByDesc('period_start')->orderByDesc('id')->get();
        $period = $contract->status === 'active' ? $contract->nextBillingPeriod() : null;
        $cheques = $contract->cheques()
            ->with(['chequeStatus:id,name,slug,color,stage', 'replacement:id,replaces_id', 'payment:id,cheque_id,payment_number', ...ChequeController::historyRelations()])
            ->orderByRaw("case when purpose = 'security_deposit' then 0 else 1 end")
            ->orderBy('sequence')
            ->orderBy('id')
            ->get()
            ->each(fn (Cheque $cheque) => $cheque->setRelation('chequeable', $contract));

        return Inertia::render('Contracts/Show', [
            'currency' => $contract->company->default_currency,
            'contract' => [
                ...self::listDetails($contract),
                'notice' => ContractNoticeController::ofContract($contract),
                'ejariNumber' => $contract->ejari_number,
                'paymentTermsDays' => $contract->payment_terms_days,
                'securityDeposit' => $contract->security_deposit === null ? null : (float) $contract->security_deposit,
                'signedOn' => $contract->signed_on?->toDateString(),
                'terminatedOn' => $contract->terminated_on?->toDateString(),
                'terminationReason' => $contract->termination_reason,
                'notes' => $contract->notes,
                'renewedFrom' => $contract->renewedFrom ? ['id' => $contract->renewedFrom->id, 'number' => $contract->renewedFrom->contract_number] : null,
                'vat' => $contract->vatDetails(),
                'renewal' => $contract->renewal ? ['id' => $contract->renewal->id, 'number' => $contract->renewal->contract_number] : null,
                ...ExtraPaymentController::ofAgreement($contract),
            ],
            'documents' => $contract->documents->map(fn (ContractDocument $document) => self::documentDetails($document)),
            'lines' => $contract->lines->map(fn (ContractLine $line) => [
                ...self::lineDetails($line),
                'capacity' => $line->capacity(),
            ]),
            'occupants' => OccupantController::ofAgreement($contract),
            'invoices' => $invoices->map(fn (Invoice $invoice) => InvoiceController::listDetails($invoice)),
            'totals' => [
                'invoiced' => round((float) $invoices->where('status', '!=', 'void')->sum('total'), 2),
                'paid' => round((float) $invoices->where('status', '!=', 'void')->sum('amount_paid'), 2),
            ],
            'nextPeriod' => $period ? ['start' => $period[0]->toDateString(), 'end' => $period[1]->toDateString()] : null,
            'cheques' => $cheques->map(fn (Cheque $cheque) => ChequeController::details($cheque)),
            'banks' => ChequeController::knownBanks($contract->company),
            'chequeStatuses' => ChequeController::statusOptions(),
            'chequeStats' => [
                'expected' => $cheques->whereNull('replaces_id')->whereNotIn('status', ['cancelled'])->count(),
                'approved' => $cheques->where('status', 'cleared')->count(),
                'cleared' => (float) $cheques->where('status', 'cleared')->sum('amount'),
                'overdue' => $cheques->filter(fn (Cheque $cheque) => $cheque->isOverdue())->count(),
                'pending' => $cheques->where('status', 'pending')->count(),
                'collected' => $cheques->whereIn('status', Cheque::stagesShownAs(['received']))->count(),
                'submitted' => $cheques->whereIn('status', Cheque::stagesShownAs(['deposited']))->count(),
                'bounced' => $cheques->filter(fn (Cheque $cheque) => $cheque->status === 'bounced' && $cheque->replacement === null)->count(),
            ],
            // What the contract allows next, and what the signed-in user may do of it.
            'can' => [
                'edit' => $contract->isEditable() && $user->can('contracts.edit'),
                'activate' => $contract->status === 'draft' && $contract->lines->isNotEmpty() && $user->can('contracts.edit'),
                'terminate' => $contract->isEditable() && $user->can('contracts.terminate'),
                'renew' => in_array($contract->status, ['active', 'ended'], true) && $contract->renewal === null && $user->can('contracts.create'),
                'invoice' => $period !== null && $user->can('invoices.create'),
                'addOccupants' => $contract->status === 'active' && $contract->end_date->gte(today()) && $user->can('occupants.create'),
                'takeOffOccupants' => $user->can('occupants.edit'),
                'scheduleCheques' => $contract->isEditable() && $cheques->isEmpty() && $contract->lines->isNotEmpty() && $user->can('cheques.schedule'),
            ],
        ]);
    }

    /**
     * Show the form for editing a draft or running contract.
     */
    public function edit(Request $request, Contract $contract): Response|RedirectResponse
    {
        $this->ensureSameCompany($request, $contract);

        if (! $contract->isEditable()) {
            return to_route('contracts.show', $contract);
        }

        $contract->load([
            'client',
            'lines' => fn (HasMany $lines) => $lines->orderBy('id'),
            'documents' => fn (HasMany $documents) => $documents->orderBy('id'),
        ]);

        return Inertia::render('Contracts/Form', [
            'contract' => [
                'id' => $contract->id,
                'contract_number' => $contract->contract_number,
                'status' => $contract->status,
                ...$contract->only(['client_id', 'ejari_number', 'payments_per_year', 'people_count', 'payment_terms_days', 'security_deposit', 'notes']),
                'start_date' => $contract->start_date->toDateString(),
                'end_date' => $contract->end_date->toDateString(),
                'signed_on' => $contract->signed_on?->toDateString(),
                'monthly_rent' => round($contract->lines->sum(fn (ContractLine $line) => (float) $line->monthly_rate), 2),
                'lines' => $contract->lines->map(fn (ContractLine $line) => [
                    'id' => $line->id,
                    ...$line->only(['unit_type', 'property_id', 'room_id', 'apartment_id', 'shop_id', 'monthly_rate', 'vat_rate', 'description']),
                    'start_date' => $line->start_date->toDateString(),
                    'end_date' => $line->end_date->toDateString(),
                ]),
                'documents' => $contract->documents->map(fn (ContractDocument $document) => self::documentDetails($document)),
                'client' => $contract->client->only([
                    'id', 'name', 'client_type', 'contact_person_name', 'phone', 'email', 'trade_license_number', 'id_type', 'id_number',
                ]),
                'occupants' => $contract->occupants()->count(),
                'vat' => $contract->vatDetails(),
                'balance' => (float) $contract->invoices()->whereNot('status', 'void')->sum(DB::raw('total - amount_paid')),
                'hasLockedCheques' => $contract->cheques()->whereNotIn('status', Cheque::EDITABLE_STATUSES)->exists(),
                'cheques' => $contract->cheques()->whereNull('replaces_id')->with('chequeStatus:id,name,slug,color,stage')->get()->map(fn (Cheque $cheque) => ChequeController::formDetails($cheque)),
                ...ExtraPaymentController::ofAgreement($contract),
            ],
            'clientId' => null,
            ...$this->formOptions($contract->company, $contract),
        ]);
    }

    /**
     * Save changes to a contract, its lines and its cheques. Saving a draft
     * (a renewal) puts it in force.
     *
     * @throws ValidationException When the contract has ended.
     */
    public function update(ContractRequest $request, Contract $contract): RedirectResponse
    {
        if (! $contract->isEditable()) {
            throw ValidationException::withMessages(['status' => 'An ended or terminated contract can no longer be changed.']);
        }

        $wasDraft = $contract->status === 'draft';

        $rebuilt = DB::transaction(function () use ($request, $contract, $wasDraft) {
            $contract->fill($request->safe()->except(self::RELATION_FIELDS));
            $contract->forceFill(['client_id' => $this->clientId($request, $contract->company)])->save();

            $this->syncLines($contract, $request->validated('lines'), (float) $request->validated('monthly_rent'));

            if ($wasDraft) {
                $contract->activate();
            } else {
                $contract->syncUnitStatuses();
            }

            $this->syncDocuments($contract, $request);
            $contract->syncCommission($request->commissionTerms(), $request->user());
            $contract->syncDeposit($request->depositTerms(), $request->user());
            $contract->syncVat($request->yearlyVatTerms(), $request->user());
            $contract->commission()->first()?->syncVat($request->vatTerms('commission_'), $request->user());

            return $contract->syncCheques($request->chequeEntries(), $request->user());
        });
        $saved = $wasDraft ? "Contract {$contract->contract_number} is now active." : "Contract {$contract->contract_number} was updated.";

        return to_route('contracts.show', $contract)->with('success', $rebuilt
            ? $saved
            : "{$saved} Its cheque schedule was kept because cheques have already been deposited; adjust them on the contract page.");
    }

    /**
     * Put a signed draft into force.
     */
    public function activate(Request $request, Contract $contract): RedirectResponse
    {
        $this->ensureSameCompany($request, $contract);

        $contract->activate();

        return back()->with('success', "Contract {$contract->contract_number} is now active.");
    }

    /**
     * End a contract early, on the termination date.
     */
    public function terminate(ContractTerminationRequest $request, Contract $contract): RedirectResponse
    {
        $contract->terminate($request->date('terminated_on'), $request->validated('termination_reason'));

        return back()->with('success', "Contract {$contract->contract_number} was terminated.");
    }

    /**
     * Start a draft for the next term, or open the renewal that already exists.
     */
    public function renew(Request $request, Contract $contract): RedirectResponse
    {
        $this->ensureSameCompany($request, $contract);

        if ($contract->renewal) {
            return to_route('contracts.show', $contract->renewal);
        }

        $renewal = $contract->startRenewal();
        $renewal->syncCheques([], $request->user());
        $renewal->syncDeposit(['payment' => 'later'], $request->user());

        return to_route('contracts.edit', $renewal)
            ->with('success', "Draft renewal {$renewal->contract_number} was created from {$contract->contract_number}. Check the dates and rates, then save.");
    }

    /**
     * A contract as the lists show it.
     *
     * @return array<string, mixed>
     */
    public static function listDetails(Contract $contract): array
    {
        $lines = $contract->lines;

        return [
            'id' => $contract->id,
            'number' => $contract->contract_number,
            'status' => $contract->status,
            'client' => ['id' => $contract->client_id, 'name' => $contract->client?->name, 'type' => $contract->client?->client_type],
            'startDate' => $contract->start_date->toDateString(),
            'endDate' => $contract->end_date->toDateString(),
            'paymentsPerYear' => $contract->payments_per_year,
            'monthlyValue' => $contract->monthlyValue(),
            'units' => [
                'rooms' => $lines->where('unit_type', 'room')->count(),
                'apartments' => $lines->where('unit_type', 'apartment')->count(),
                'shops' => $lines->where('unit_type', 'shop')->count(),
            ],
            'people' => $contract->people_count,
            'balance' => $contract->balance === null ? null : round((float) $contract->balance, 2),
            'daysLeft' => (int) today()->diffInDays($contract->end_date, false),
        ];
    }

    /**
     * A contract line with a readable name for its unit, and where a room is
     * in its property (load the room's block and floor for that).
     *
     * @return array<string, mixed>
     */
    public static function lineDetails(ContractLine $line): array
    {
        return [
            'id' => $line->id,
            'unitType' => $line->unit_type,
            'property' => $line->property->only(['id', 'name', 'code']),
            'roomNumber' => $line->room?->room_number,
            'roomId' => $line->room_id,
            'roomBlock' => $line->room?->block,
            'roomFloor' => $line->room?->floor_number,
            'apartmentNumber' => $line->apartment?->apartment_number,
            'apartmentId' => $line->apartment_id,
            'shopNumber' => $line->shop?->shop_number,
            'shopId' => $line->shop_id,
            'monthlyRate' => (float) $line->monthly_rate,
            'vatRate' => (float) $line->vat_rate,
            'startDate' => $line->start_date->toDateString(),
            'endDate' => $line->end_date->toDateString(),
            'description' => $line->description,
        ];
    }

    /**
     * Create, update and remove lines to match the submitted units, sharing
     * the monthly rent equally between them. Each unit a line has not
     * finished with takes the line's share as its monthly rent. A new line
     * rents its unit whole, with VAT on a shop; a line already on the
     * contract keeps its VAT. Rooms the lines held before recount whether
     * they are occupied.
     *
     * @param  list<array<string, mixed>>  $lines
     */
    private function syncLines(Contract $contract, array $lines, float $monthlyRent): void
    {
        $existing = $contract->lines()->get()->keyBy('id');
        $previousRoomIds = $existing->pluck('room_id')->filter()->unique();
        $kept = [];

        foreach ($lines as $attributes) {
            $line = $existing->get($attributes['id'] ?? null) ?? new ContractLine([
                'vat_rate' => $attributes['unit_type'] === 'shop' ? ContractLine::SHOP_VAT_RATE : 0,
            ]);
            $line->fill(Arr::only($attributes, ['unit_type', 'property_id', 'room_id', 'apartment_id', 'shop_id', 'start_date', 'end_date']));
            $kept[] = $line;
        }

        ContractLine::shareRent($kept, $monthlyRent);

        foreach ($kept as $line) {
            $line->forceFill(['company_id' => $contract->company_id, 'contract_id' => $contract->id])->save();

            if ($line->end_date->gte(today())) {
                $line->priceUnit();
            }
        }

        $keptIds = array_map(fn (ContractLine $line) => $line->id, $kept);

        foreach ($existing->except($keptIds) as $removed) {
            $removed->delete();
            $this->releaseUnit($removed);
        }

        Room::query()->whereKey($previousRoomIds)->get()->each->recalculateOccupancy();
    }

    /**
     * The chosen client, or a new active client created from the details entered.
     */
    private function clientId(ContractRequest $request, Company $company): int
    {
        if ($request->validated('client_mode') !== 'new') {
            return $request->integer('client_id');
        }

        return $company->clients()->create([...array_filter($request->validated('new_client')), 'status' => 'active'])->id;
    }

    /**
     * Make the contract's documents match the submitted list: listed ones
     * are updated (keeping their file unless a new one is uploaded), new ones
     * are created and any left out are removed.
     */
    private function syncDocuments(Contract $contract, ContractRequest $request): void
    {
        $submitted = collect($request->validated('documents', []));
        $existing = $contract->documents()->get()->keyBy('id');

        $contract->documents()->whereNotIn('id', $submitted->pluck('id')->filter()->all())->delete();

        foreach ($submitted as $index => $input) {
            $attributes = Arr::only($input, ['document_type', 'title', 'document_number', 'issued_on', 'expires_on', 'notes']);
            $file = $request->file("documents.{$index}.file");

            if ($file) {
                $attributes['file_url'] = '/storage/'.$file->store("contracts/{$contract->id}", 'public');
            }

            $document = isset($input['id']) ? $existing->get($input['id']) : null;

            if ($document) {
                $document->update($attributes);
            } elseif ($file) {
                $contract->documents()->create($attributes);
            }
        }
    }

    /**
     * A contract document as the pages show it.
     *
     * @return array<string, mixed>
     */
    public static function documentDetails(ContractDocument $document): array
    {
        return [
            'id' => $document->id,
            ...$document->only(['document_type', 'title', 'document_number', 'notes', 'file_url']),
            'issued_on' => $document->issued_on?->toDateString(),
            'expires_on' => $document->expires_on?->toDateString(),
        ];
    }

    /**
     * An apartment or shop taken off a contract becomes vacant again, unless
     * another live contract still holds it.
     */
    private function releaseUnit(ContractLine $line): void
    {
        $unit = $line->apartment ?? $line->shop;

        if ($unit && in_array($unit->status, ['occupied', 'reserved'], true) && ! $line->unitHeldByAnotherContract()) {
            $unit->update(['status' => 'vacant']);
        }
    }

    /**
     * Clients, and each property's rentable units with their list prices and
     * whether other live contracts or short-term rentals already hold them,
     * for the form.
     *
     * @return array<string, mixed>
     */
    private function formOptions(Company $company, ?Contract $contract = null): array
    {
        $held = ContractLine::query()
            ->where('company_id', $company->id)
            ->whereDate('end_date', '>=', today())
            ->whereHas('contract', fn (Builder $contracts) => $contracts->whereIn('status', ['draft', 'active']))
            ->when($contract, fn (Builder $query) => $query->whereNot('contract_id', $contract->id))
            ->get(['unit_type', 'room_id', 'apartment_id', 'shop_id']);
        $heldRooms = $held->whereNotNull('room_id')->pluck('room_id')->concat(RoomRental::heldRoomIds($company->id))->flip();
        $heldApartments = $held->whereNotNull('apartment_id')->pluck('apartment_id')->flip();
        $heldShops = $held->whereNotNull('shop_id')->pluck('shop_id')->flip();

        return [
            'idTypes' => Client::ID_TYPES,
            'documentTypes' => ContractDocument::TYPES,
            'currency' => $company->default_currency,
            // Companies and people, as on the short-term rental form, with the contract's own client even if inactive.
            'clients' => $company->clients()
                ->where(fn (Builder $clients) => $clients->where('status', 'active')->when($contract, fn (Builder $query) => $query->orWhereKey($contract->client_id)))
                ->orderBy('name')
                ->get(['id', 'name', 'phone', 'client_type', 'id_number'])
                ->map(fn (Client $client) => [
                    'id' => $client->id,
                    'name' => $client->name,
                    'phone' => $client->phone,
                    'type' => $client->client_type,
                    'idNumber' => $client->id_number,
                ]),
            'properties' => $company->properties()
                ->with([
                    'rooms' => fn (HasMany $rooms) => $rooms->orderBy('room_number'),
                    'rooms.roomType:id,name,slug',
                    'apartments' => fn (HasMany $apartments) => $apartments->orderBy('apartment_number'),
                    'shops' => fn (HasMany $shops) => $shops->orderBy('shop_number'),
                ])
                ->orderBy('name')
                ->get()
                ->map(fn (Property $property) => [
                    'id' => $property->id,
                    'name' => $property->name,
                    'code' => $property->code,
                    'rooms' => $property->rooms->map(fn (Room $room) => [
                        'id' => $room->id,
                        'number' => $room->room_number,
                        'capacity' => $room->capacity,
                        'rate' => $room->monthly_rent === null ? null : (float) $room->monthly_rent,
                        'status' => $room->status,
                        'type' => $room->roomType?->only(['name', 'slug']),
                        'held' => $heldRooms->has($room->id),
                    ]),
                    'apartments' => $property->apartments->map(fn (Apartment $apartment) => [
                        'id' => $apartment->id,
                        'number' => $apartment->apartment_number,
                        'rate' => $apartment->monthly_rent === null ? null : (float) $apartment->monthly_rent,
                        'status' => $apartment->status,
                        'bedrooms' => $apartment->bedrooms,
                        'held' => $heldApartments->has($apartment->id),
                    ]),
                    'shops' => $property->shops->map(fn (Shop $shop) => [
                        'id' => $shop->id,
                        'number' => $shop->shop_number,
                        'rate' => $shop->monthly_rent === null ? null : (float) $shop->monthly_rent,
                        'status' => $shop->status,
                        'held' => $heldShops->has($shop->id),
                    ]),
                ]),
            'paymentsPerYear' => Contract::PAYMENTS_PER_YEAR,
            'banks' => ChequeController::knownBanks($company),
            'unitTypes' => ContractLine::UNIT_TYPES,
        ];
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return HasMany<Contract, Company>
     */
    private function filteredQuery(Company $company, array $filters, ?string $except = null): HasMany
    {
        $search = $filters['search'];

        return $company->contracts()
            ->when($search !== '', fn (Builder $query) => $query->where(fn (Builder $query) => $query
                ->whereLike('contracts.contract_number', "%{$search}%")
                ->orWhereLike('contracts.ejari_number', "%{$search}%")
                ->orWhereHas('client', fn (Builder $clients) => $clients->whereLike('name', "%{$search}%"))))
            ->when($except !== 'status' && $filters['status'] !== [], fn (Builder $query) => $query->whereIn('contracts.status', $filters['status']))
            ->when($except !== 'types' && $filters['types'] !== [], fn (Builder $query) => $query
                ->whereHas('client', fn (Builder $clients) => $clients->whereIn('client_type', $filters['types'])));
    }

    /**
     * @return array<string, mixed>
     */
    private function summary(Company $company): array
    {
        $active = $company->contracts()->where('status', 'active')->with('lines.room:id,capacity')->get();

        return [
            'active' => $active->count(),
            'drafts' => $company->contracts()->where('status', 'draft')->count(),
            'monthlyValue' => round($active->sum(fn (Contract $contract) => $contract->monthlyValue()), 2),
            'contractedRooms' => (int) $active->sum(fn (Contract $contract) => $contract->lines
                ->filter(fn (ContractLine $line) => $line->unit_type === 'room' && $line->covers(today()))
                ->count()),
            // How many people those rooms sleep, to set the people living under the contracts against.
            'contractedCapacity' => (int) $active->sum(fn (Contract $contract) => $contract->lines
                ->filter(fn (ContractLine $line) => $line->covers(today()))
                ->sum(fn (ContractLine $line) => $line->capacity())),
            // People the contracts running today are for; short-term rentals are left out.
            'people' => (int) $active->filter(fn (Contract $contract) => $contract->start_date->lte(today()) && $contract->end_date->gte(today()))->sum('people_count'),
            'expiringSoon' => $active->filter(fn (Contract $contract) => $contract->end_date->lte(today()->addDays(60)))->count(),
        ];
    }
}
