<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\ChecksPropertyCompliance;
use App\Http\Controllers\Concerns\ReadsPropertyMoney;
use App\Http\Requests\PropertyRequest;
use App\Models\Apartment;
use App\Models\Cheque;
use App\Models\Client;
use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\HeadLease;
use App\Models\Landlord;
use App\Models\MaintenanceContract;
use App\Models\MaintenanceJob;
use App\Models\Property;
use App\Models\PropertyDocument;
use App\Models\PropertyType;
use App\Models\Room;
use App\Models\RoomRental;
use App\Models\Shop;
use App\Models\UtilityMeter;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

class PropertyController extends Controller
{
    use ChecksPropertyCompliance, ReadsPropertyMoney;

    public const STATUSES = ['active', 'inactive', 'under_maintenance'];

    public const OWNERSHIP_TYPES = ['owned', 'leased'];

    public const SORTS = ['name', 'code', 'occupancy', 'rooms', 'rent_roll', 'lease_end', 'created'];

    public const PER_PAGE_OPTIONS = [10, 25, 50];

    /**
     * Columns matched by the search box.
     */
    private const SEARCHABLE_COLUMNS = ['name', 'code', 'address', 'area', 'city', 'building_name', 'makani_number'];

    /**
     * List the company's properties with search, filters, sorting and paging.
     */
    public function index(Request $request): Response
    {
        // Queried directly so the company is not cached on the shared `auth.user` prop.
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Properties/Index', ['company' => null]);
        }

        $filters = $this->filters($request);

        $query = $this->filteredQuery($company, $filters)
            ->with(['propertyType:id,name,slug', 'landlord:id,name'])
            ->withOccupancy()
            ->withUnitOccupancy()
            ->withCount('documents');

        $this->applySort($query, $filters);

        $properties = $query->paginate($filters['perPage'])->withQueryString();
        $rent = $this->rentThisMonth($company, $properties->getCollection()->modelKeys());
        $compliance = $this->propertyCompliance($properties->getCollection());

        return Inertia::render('Properties/Index', [
            'company' => ['currency' => $company->default_currency],
            'filters' => $filters,
            'facets' => $this->facets($company, $filters),
            'summary' => $this->summary($company),
            'properties' => $properties->through(fn (Property $property) => [
                ...$this->propertyDetails($property),
                'rentThisMonth' => $rent[$property->id],
                'compliance' => [...$compliance[$property->id], 'documents' => $property->documents_count],
            ]),
        ]);
    }

    /**
     * Show the form for adding a property.
     */
    public function create(Request $request): Response
    {
        abort_if($request->user()->company_id === null, 403);

        return Inertia::render('Properties/Form', [
            'property' => null,
            'unitSummary' => null,
            ...$this->formOptions($request->user()->company_id),
        ]);
    }

    /**
     * Save a new property with its documents.
     */
    public function store(PropertyRequest $request): RedirectResponse
    {
        $company = Company::findOrFail($request->user()->company_id);

        [$property, $added] = DB::transaction(function () use ($request, $company) {
            $property = $company->properties()->create($this->propertyAttributes($request, $company));
            $this->syncDocuments($property, $request, $this->syncLease($property, $request));
            $this->syncMeters($property, $request);

            return [$property, $property->addUnits($request->validated('units', []))];
        });

        return to_route('properties.index')->with('success', trim("{$property->name} was added. {$this->unitsMessage($added)}"));
    }

    /**
     * Show a property: its details, every unit by how full it is, this
     * month's rent, the landlord with every head lease and its cheques,
     * every client contract with its cheques, the short-term rentals, who
     * rents what, its money over the last year, its upkeep and its
     * documents. Cheques come with the company's statuses and known banks,
     * so they can be paid, cashed, cancelled or recorded in place. Cheques,
     * money and upkeep come only to those who may open the pages they come
     * from.
     */
    public function show(Request $request, Property $property): Response
    {
        abort_unless($property->company_id === $request->user()->company_id, 404);

        $property = Property::query()
            ->whereKey($property->id)
            ->with([
                'propertyType:id,name,slug',
                'landlord',
                'company:id,default_currency,timezone',
                'documents' => fn ($query) => $query->orderBy('id'),
                'documents.headLease:id,lease_number',
            ])
            ->withOccupancy()
            ->withUnitOccupancy()
            ->firstOrFail();
        $lease = $property->currentLease();
        $clients = $this->clientShares($property);
        $mayViewLeaseCheques = Gate::any(['head_leases.view', 'cheques.view']);
        $mayViewClientCheques = Gate::any(['cheques.view', 'contracts.view']);
        $contractModels = $this->contracts($property, $mayViewClientCheques);
        $contracts = $contractModels->map(fn (Contract $contract) => [
            ...ContractController::listDetails($contract),
            'people' => $contract->peopleAt($property->id),
            'cheques' => $mayViewClientCheques ? $contract->cheques->map(fn (Cheque $cheque) => ChequeController::details($cheque))->all() : null,
            'chequeSummary' => $mayViewClientCheques ? TenantContractController::chequeSummary($contract->cheques) : null,
        ])->all();
        $rentals = Gate::allows('rentals.view') ? $this->shortTermRentals($property) : [];

        return Inertia::render('Properties/Show', [
            'currency' => $property->company->default_currency,
            'property' => [
                ...$this->propertyDetails($property),
                'countryCode' => $property->country_code,
                'createdAt' => $property->created_at?->toDateString(),
                'shops' => $property->shops_count,
                'apartments' => $property->apartments_count,
                'occupancy' => $this->occupancyBreakdown($property),
                'street' => $property->street,
                'plotNumber' => $property->plot_number,
                'poBox' => $property->po_box,
                'totalFloors' => $property->total_floors,
                'totalUnits' => $property->total_units,
                'facilities' => $property->only(PropertyRequest::FACILITIES),
                'notes' => $property->notes,
                'lease' => $lease ? [
                    'id' => $lease->id,
                    'number' => $lease->lease_number,
                    'status' => $lease->status,
                    'startDate' => $lease->start_date->toDateString(),
                    'endDate' => $lease->end_date->toDateString(),
                    'possessionEndDate' => $lease->possession_end_date->toDateString(),
                    'rentFree' => HeadLeaseController::rentFreeDetails($lease),
                ] : null,
            ],
            'meters' => $this->meters($property),
            'rent' => $this->rentStatement($property, $lease),
            'tenancy' => $this->tenancy($property, $clients, $contracts),
            'landlord' => $this->landlordDetails($property),
            'leases' => $this->leases($property, $mayViewLeaseCheques),
            'contracts' => $contracts,
            'contractCheques' => $mayViewClientCheques ? TenantContractController::chequeSummary($contractModels->flatMap->cheques) : null,
            'chequeStatuses' => $mayViewLeaseCheques || $mayViewClientCheques ? ChequeController::statusOptions() : [],
            'banks' => $mayViewLeaseCheques || $mayViewClientCheques ? ChequeController::knownBanks($property->company) : [],
            'clients' => $clients,
            'rentals' => $rentals,
            'money' => Gate::any(['property_payments.view', 'analyze.view']) ? $this->moneyOverYear($property) : null,
            'upkeep' => $this->upkeep($property),
            'documents' => $property->documents->map(fn (PropertyDocument $document) => [
                'id' => $document->id,
                ...$document->only(['document_type', 'title', 'document_number', 'file_url', 'head_lease_id']),
                'expires_on' => $document->expires_on?->toDateString(),
                'lease_number' => $document->headLease?->lease_number,
            ]),
        ]);
    }

    /**
     * Show the form for editing a property.
     */
    public function edit(Request $request, Property $property): Response
    {
        abort_unless($property->company_id === $request->user()->company_id, 404);

        $property->load(['documents' => fn ($query) => $query->orderBy('id')]);
        $lease = $property->currentLease();

        return Inertia::render('Properties/Form', [
            'unitSummary' => $this->unitSummary($property),
            'existingUnits' => $this->existingUnits($property),
            'property' => [
                'id' => $property->id,
                ...$property->only([
                    'name', 'code', 'property_type_id', 'status', 'cover_image_url',
                    'country_code', 'city', 'area', 'street', 'building_name', 'plot_number',
                    'makani_number', 'po_box', 'address', 'map_url',
                    'contact_person_name', 'contact_person_phone',
                    'ownership_type', 'landlord_id', 'notes', 'total_floors', 'total_units',
                    ...PropertyRequest::FACILITIES,
                ]),
                'latitude' => $property->latitude,
                'longitude' => $property->longitude,
                // The form edits the contract dates; the property's own are when the lease holds it, free months included.
                'lease_start_date' => ($lease?->start_date ?? $property->lease_start_date)?->toDateString(),
                'lease_end_date' => ($lease?->end_date ?? $property->lease_end_date)?->toDateString(),
                ...($lease?->only(PropertyRequest::LEASE_TERMS) ?? []),
                ...($lease?->depositDetails() ?? []),
                'lease' => $lease ? [
                    'id' => $lease->id,
                    'number' => $lease->lease_number,
                    'hasLockedCheques' => $lease->cheques()->whereNotIn('status', Cheque::EDITABLE_STATUSES)->exists(),
                    'cheques' => $lease->cheques()->whereNull('replaces_id')->with('chequeStatus:id,name,slug,color,stage')->get()->map(fn (Cheque $cheque) => ChequeController::formDetails($cheque)),
                ] : null,
                'meters' => $property->utilityMeters()->inListOrder()->get(['id', 'kind', 'meter_number', 'account_number', 'provider', 'location']),
                'documents' => $property->documents->map(fn (PropertyDocument $document) => [
                    'id' => $document->id,
                    'document_type' => $document->document_type,
                    'title' => $document->title,
                    'document_number' => $document->document_number,
                    'issued_on' => $document->issued_on?->toDateString(),
                    'expires_on' => $document->expires_on?->toDateString(),
                    'notes' => $document->notes,
                    'file_url' => $document->file_url,
                ]),
            ],
            ...$this->formOptions($request->user()->company_id),
        ]);
    }

    /**
     * Save changes to a property, its documents and its units: saved units
     * are changed or removed first, then new ones are added.
     */
    public function update(PropertyRequest $request, Property $property): RedirectResponse
    {
        $counts = DB::transaction(function () use ($request, $property) {
            $property->update($this->propertyAttributes($request, $property->company));
            $this->syncDocuments($property, $request, $this->syncLease($property, $request));
            Property::syncStatusWithLeases([$property->id]);
            $this->syncMeters($property, $request);

            $counts = $property->changeUnits($request->validated('unit_edits', []), $request->validated('removed_units', []));

            foreach ($property->addUnits($request->validated('units', [])) as $kind => $added) {
                $counts['added'][$kind] += $added;
            }

            return $counts;
        });

        $changes = collect($counts)->map($this->unitsMessage(...))->filter()->join(' ');

        return to_route('properties.index')->with('success', trim("{$property->name} was updated. {$changes}"));
    }

    /**
     * How many rooms, shops and apartments the property already has, and the
     * next free number of each, to start new batches from.
     *
     * @return array<string, array{count: int, next: string}>
     */
    private function unitSummary(Property $property): array
    {
        $kinds = ['rooms' => ['room_number', '101'], 'shops' => ['shop_number', 'S-01'], 'apartments' => ['apartment_number', 'A-101']];

        return collect($kinds)->map(function (array $kind, string $relation) use ($property) {
            [$column, $fallback] = $kind;
            $numbers = $property->{$relation}()->pluck($column);

            return ['count' => $numbers->count(), 'next' => Property::nextUnitNumber($numbers, $fallback)];
        })->all();
    }

    /**
     * The property's rooms, shops and apartments for the edit form to list
     * floor by floor or block by block, in number order. A `locked` unit
     * has records pointing at it, so it can't be removed.
     *
     * @return array<string, list<array<string, mixed>>>
     */
    private function existingUnits(Property $property): array
    {
        $locked = array_map(array_flip(...), $property->unitsInUse());
        $sizes = ['rooms' => ['capacity'], 'shops' => [], 'apartments' => ['bedrooms']];

        return collect(Property::UNIT_NUMBER_COLUMNS)
            ->map(fn (string $column, string $kind) => $property->{$kind}()
                ->get(['id', $column, 'floor_number', 'block', 'area_sqm', ...$sizes[$kind]])
                ->sortBy($column, SORT_NATURAL | SORT_FLAG_CASE)
                ->map(fn (Room|Shop|Apartment $unit) => [
                    'id' => $unit->id,
                    'number' => $unit->{$column},
                    ...$unit->only(['floor_number', 'block', ...$sizes[$kind]]),
                    'area_sqm' => $unit->area_sqm === null ? null : (float) $unit->area_sqm,
                    'locked' => isset($locked[$kind][$unit->id]),
                ])
                ->values()
                ->all())
            ->all();
    }

    /**
     * "5 rooms and 2 shops were added." for what a save added, removed or
     * changed (`$change`), or nothing.
     *
     * @param  array{rooms: int, shops: int, apartments: int}  $counts
     */
    private function unitsMessage(array $counts, string $change = 'added'): string
    {
        $parts = collect(['rooms' => 'room', 'shops' => 'shop', 'apartments' => 'apartment'])
            ->filter(fn (string $noun, string $kind) => $counts[$kind] > 0)
            ->map(fn (string $noun, string $kind) => $counts[$kind].' '.Str::plural($noun, $counts[$kind]))
            ->values();

        if ($parts->isEmpty()) {
            return '';
        }

        return $parts->join(', ', ' and ').(array_sum($counts) === 1 ? ' was ' : ' were ')."{$change}.";
    }

    /**
     * @return array<string, mixed>
     */
    private function formOptions(int $companyId): array
    {
        $company = Company::findOrFail($companyId);

        return [
            'currency' => $company->default_currency,
            'banks' => ChequeController::knownBanks($company),
            'landlords' => Landlord::query()
                ->where('company_id', $companyId)
                ->orderBy('name')
                ->get(['id', 'name', 'landlord_type', 'phone']),
            'propertyTypes' => PropertyType::query()
                ->where('is_active', true)
                ->orderBy('sort_order')
                ->get(['id', 'name', 'slug']),
            'documentTypes' => PropertyDocument::TYPES,
            'requiredDocumentTypes' => PropertyDocument::REQUIRED_TYPES,
            'paymentsPerYear' => HeadLease::PAYMENTS_PER_YEAR,
            'maxRentFreeMonths' => HeadLease::MAX_RENT_FREE_MONTHS,
            'countries' => array_column(CompanyOnboardingController::countries(), 'code'),
            'defaultLocation' => ['country_code' => $company->country_code ?: 'AE', 'city' => $company->city ?? ''],
            'places' => $company->knownPlaces(),
        ];
    }

    /**
     * Who rents what in the property: for each client with a live contract
     * line here, the rooms, shops and apartments they hold, their contracts
     * and the monthly value, the biggest first.
     *
     * @return list<array<string, mixed>>
     */
    private function clientShares(Property $property): array
    {
        return $property->contractLines()
            ->whereDate('end_date', '>=', today())
            ->whereHas('contract', fn (Builder $contracts) => $contracts->whereIn('status', ['draft', 'active']))
            ->with(['contract:id,client_id,contract_number,status', 'contract.client:id,name,client_type'])
            ->get()
            ->groupBy(fn (ContractLine $line) => $line->contract->client_id)
            ->map(function (Collection $lines) {
                $client = $lines->first()->contract->client;

                return [
                    'id' => $client->id,
                    'name' => $client->name,
                    'type' => $client->client_type,
                    'rooms' => $lines->where('unit_type', 'room')->pluck('room_id')->unique()->count(),
                    'shops' => $lines->where('unit_type', 'shop')->count(),
                    'apartments' => $lines->where('unit_type', 'apartment')->count(),
                    'monthly' => round($lines->sum(fn (ContractLine $line) => (float) $line->monthly_rate), 2),
                    'contracts' => $lines->pluck('contract')->unique('id')
                        ->map(fn (Contract $contract) => ['id' => $contract->id, 'number' => $contract->contract_number, 'status' => $contract->status])
                        ->values()
                        ->all(),
                ];
            })
            ->sortBy([['rooms', 'desc'], ['monthly', 'desc']])
            ->values()
            ->all();
    }

    /**
     * Every unit in the property, counted explicitly: shops and apartments
     * by status. Rooms are in `roomOccupancy`.
     *
     * @return array{shops: array<string, int>, apartments: array<string, int>}
     */
    private function occupancyBreakdown(Property $property): array
    {
        return [
            'shops' => $this->statusCounts($property->shops(), Shop::STATUSES),
            'apartments' => $this->statusCounts($property->apartments(), Apartment::STATUSES),
        ];
    }

    /**
     * How many of `$units` are in each of `$statuses`, with their total.
     *
     * @param  HasMany<Shop, Property>|HasMany<Apartment, Property>  $units
     * @param  list<string>  $statuses
     * @return array<string, int>
     */
    private function statusCounts(HasMany $units, array $statuses): array
    {
        $counts = $units->toBase()
            ->groupBy('status')
            ->selectRaw('status, count(*) as aggregate')
            ->pluck('aggregate', 'status')
            ->map(fn (mixed $aggregate) => (int) $aggregate);

        return [
            'total' => $counts->sum(),
            ...array_combine($statuses, array_map(fn (string $status) => $counts->get($status, 0), $statuses)),
        ];
    }

    /**
     * Who the property is leased from: their contact, registration and bank
     * details, and the other properties the company leases from them. Null
     * for a property the company owns.
     *
     * @return array<string, mixed>|null
     */
    private function landlordDetails(Property $property): ?array
    {
        $landlord = $property->landlord;

        if ($landlord === null) {
            return null;
        }

        return [
            'id' => $landlord->id,
            'name' => $landlord->name,
            'type' => $landlord->landlord_type,
            'contactName' => $landlord->contact_person_name,
            'phone' => $landlord->phone,
            'email' => $landlord->email,
            'address' => $landlord->address,
            'tradeLicenseNumber' => $landlord->trade_license_number,
            'idNumber' => $landlord->id_number,
            'taxRegistrationNumber' => $landlord->tax_registration_number,
            'bankName' => $landlord->bank_name,
            'accountName' => $landlord->account_name,
            'iban' => $landlord->iban,
            'notes' => $landlord->notes,
            'properties' => $landlord->properties()
                ->whereKeyNot($property->id)
                ->withOccupancy()
                ->orderBy('name')
                ->get()
                ->map(fn (Property $other) => [
                    'id' => $other->id,
                    'name' => $other->name,
                    'code' => $other->code,
                    'city' => $other->city,
                    'area' => $other->area,
                    'roomOccupancy' => Room::occupancyBreakdown((int) $other->rooms_count, (int) $other->occupied_rooms_count, (int) $other->available_rooms_count),
                ])
                ->all(),
        ];
    }

    /**
     * Every client contract that rents something in the property, live ones
     * first. Their units and monthly value count only what they rent here. `$withCheques` loads each contract's cheques,
     * which cover the whole contract, also where it rents elsewhere.
     *
     * @return Collection<int, Contract>
     */
    private function contracts(Property $property, bool $withCheques): Collection
    {
        $here = fn (Builder|HasMany $lines) => $lines->where('contract_lines.property_id', $property->id);

        return Contract::query()
            ->whereHas('lines', $here)
            ->with([
                'client:id,name,client_type',
                'lines' => $here,
                ...($withCheques ? ['cheques' => fn (MorphMany $cheques) => ChequeController::scheduleOrder($cheques)] : []),
            ])
            ->orderByRaw("case status when 'active' then 0 when 'draft' then 1 else 2 end")
            ->orderByDesc('start_date')
            ->orderByDesc('id')
            ->get()
            ->each(fn (Contract $contract) => $withCheques && $contract->cheques->each(fn (Cheque $cheque) => $cheque->setRelation('chequeable', $contract)));
    }

    /**
     * The validated property columns, with an uploaded cover stored on the
     * public disk.
     *
     * @return array<string, mixed>
     */
    private function propertyAttributes(PropertyRequest $request, Company $company): array
    {
        $attributes = Arr::except($request->validated(), ['cover_image', 'documents', 'cheques', 'landlord_mode', 'new_landlord', 'units', 'unit_edits', 'removed_units', 'meters', ...PropertyRequest::LEASE_TERMS]);

        if ($request->validated('landlord_mode') === 'new') {
            $attributes['landlord_id'] = $company->landlords()->create($request->validated('new_landlord'))->id;
        }

        if ($request->hasFile('cover_image')) {
            $attributes['cover_image_url'] = $this->storePublicly($request->file('cover_image'), 'properties/covers');
        }

        return $attributes;
    }

    /**
     * Create or update the head lease of a leased property from the terms,
     * cheques and deposit payment entered with it.
     */
    private function syncLease(Property $property, PropertyRequest $request): ?HeadLease
    {
        if ($property->ownership_type !== 'leased') {
            return null;
        }

        $lease = $property->syncHeadLease($request->safe()->only(PropertyRequest::LEASE_TERMS), $request->chequeEntries(), $request->user());
        $lease->recordDeposit($request->depositPayment());

        return $lease;
    }

    /**
     * Make the property's documents match the submitted list: listed ones
     * are updated (keeping their file unless a new one is uploaded), new ones
     * are created (filed under the property's lease, if any) and any left
     * out are removed.
     */
    private function syncDocuments(Property $property, PropertyRequest $request, ?HeadLease $lease): void
    {
        $submitted = collect($request->validated('documents', []));
        $existing = $property->documents()->get()->keyBy('id');

        $property->documents()
            ->whereNotIn('id', $submitted->pluck('id')->filter()->all())
            ->delete();

        foreach ($submitted as $index => $input) {
            $attributes = Arr::only($input, ['document_type', 'title', 'document_number', 'issued_on', 'expires_on', 'notes']);
            $file = $request->file("documents.{$index}.file");

            if ($file) {
                $attributes['file_url'] = $this->storePublicly($file, "properties/{$property->id}/documents");
            }

            $document = isset($input['id']) ? $existing->get($input['id']) : null;

            if ($document) {
                $document->update($attributes);
            } elseif ($file) {
                $property->documents()->create([...$attributes, 'head_lease_id' => $lease?->id]);
            }
        }
    }

    /**
     * Make the property's electricity and water meters match the submitted
     * list: listed ones are updated, new ones created and any left out
     * removed. A removed meter's paid bills stay as plain expenses.
     */
    private function syncMeters(Property $property, PropertyRequest $request): void
    {
        $submitted = collect($request->validated('meters', []));
        $existing = $property->utilityMeters()->get()->keyBy('id');

        $property->utilityMeters()
            ->whereNotIn('id', $submitted->pluck('id')->filter()->all())
            ->delete();

        foreach ($submitted as $input) {
            $attributes = Arr::only($input, ['kind', 'meter_number', 'account_number', 'provider', 'location']);
            $meter = isset($input['id']) ? $existing->get($input['id']) : null;

            if ($meter) {
                $meter->update($attributes);
            } elseif (! isset($input['id'])) {
                $property->utilityMeters()->make($attributes)->forceFill(['company_id' => $property->company_id])->save();
            }
        }
    }

    private function storePublicly(UploadedFile $file, string $directory): string
    {
        return '/storage/'.$file->store($directory, 'public');
    }

    /**
     * The list options from the query string. Unknown values fall back to the
     * defaults rather than failing, so a stale or hand-edited link still opens.
     *
     * @return array{search: string, types: list<string>, status: list<string>, ownership: list<string>, cities: list<string>, sort: string, direction: string, perPage: int}
     */
    private function filters(Request $request): array
    {
        $sort = $request->string('sort')->toString();
        $perPage = $request->integer('perPage');

        return [
            'search' => $request->string('search')->trim()->limit(100, '')->toString(),
            'types' => $this->listParameter($request, 'types'),
            'status' => array_values(array_intersect($this->listParameter($request, 'status'), self::STATUSES)),
            'ownership' => array_values(array_intersect($this->listParameter($request, 'ownership'), self::OWNERSHIP_TYPES)),
            'cities' => $this->listParameter($request, 'cities'),
            'sort' => in_array($sort, self::SORTS, true) ? $sort : 'name',
            'direction' => $request->input('direction') === 'desc' ? 'desc' : 'asc',
            'perPage' => in_array($perPage, self::PER_PAGE_OPTIONS, true) ? $perPage : self::PER_PAGE_OPTIONS[0],
        ];
    }

    /**
     * @return list<string>
     */
    private function listParameter(Request $request, string $key): array
    {
        return collect(Arr::wrap($request->input($key)))
            ->filter(fn (mixed $value) => is_string($value) && $value !== '')
            ->unique()
            ->values()
            ->all();
    }

    /**
     * The company's properties narrowed by the search and filters. A facet
     * named in `$except` is left out, so its own options can be counted
     * against everything else that is selected.
     *
     * @param  array<string, mixed>  $filters
     * @return HasMany<Property, Company>
     */
    private function filteredQuery(Company $company, array $filters, ?string $except = null): HasMany
    {
        return $company->properties()
            ->when($filters['search'] !== '', fn (Builder $query) => $query->where(function (Builder $query) use ($filters) {
                foreach (self::SEARCHABLE_COLUMNS as $column) {
                    $query->orWhereLike($column, "%{$filters['search']}%");
                }
            }))
            ->when($except !== 'types' && $filters['types'] !== [], fn (Builder $query) => $query
                ->whereHas('propertyType', fn (Builder $types) => $types->whereIn('slug', $filters['types'])))
            ->when($except !== 'status' && $filters['status'] !== [], fn (Builder $query) => $query
                ->whereIn('status', $filters['status']))
            ->when($except !== 'ownership' && $filters['ownership'] !== [], fn (Builder $query) => $query
                ->whereIn('ownership_type', $filters['ownership']))
            ->when($except !== 'cities' && $filters['cities'] !== [], fn (Builder $query) => $query
                ->whereIn('city', $filters['cities']));
    }

    /**
     * Order by the chosen column, then by id so pages never shuffle.
     *
     * @param  HasMany<Property, Company>  $query
     * @param  array<string, mixed>  $filters
     */
    private function applySort(HasMany $query, array $filters): void
    {
        $direction = $filters['direction'];

        match ($filters['sort']) {
            'code' => $query->orderBy('code', $direction),
            'occupancy' => $query->orderBy($this->occupancyRateQuery(), $direction),
            'rooms' => $query->orderBy('rooms_count', $direction),
            'rent_roll' => $query->orderBy('rent_roll', $direction),
            // Owned properties have no lease end, so they always follow the leased ones.
            'lease_end' => $query->orderByRaw('lease_end_date is null')->orderBy('lease_end_date', $direction),
            'created' => $query->orderBy('created_at', $direction),
            default => $query->orderBy('name', $direction),
        };

        $query->orderBy('id');
    }

    /**
     * Occupied rooms, shops and apartments as a share of those in service,
     * per property, as on each property's occupancy ring. Properties with
     * none in service sort as -1, below every real rate.
     */
    private function occupancyRateQuery(): QueryBuilder
    {
        $unitStatuses = fn (string $unitClass) => $unitClass::query()->select('property_id')
            ->selectRaw("case when status = 'occupied' then 1 else 0 end as occupied")
            ->selectRaw('case when status in (?, ?, ?) then 1 else 0 end as in_service', ['occupied', ...Property::AVAILABLE_UNIT_STATUSES]);

        $units = Room::query()->select('property_id')
            ->selectRaw('case when is_occupied then 1 else 0 end as occupied')
            ->selectRaw('case when is_occupied or status = ? then 1 else 0 end as in_service', ['active'])
            ->unionAll($unitStatuses(Shop::class))
            ->unionAll($unitStatuses(Apartment::class));

        return DB::query()
            ->fromSub($units, 'units')
            ->selectRaw('coalesce(sum(units.occupied) * 1.0 / nullif(sum(units.in_service), 0), -1)')
            ->whereColumn('units.property_id', 'properties.id');
    }

    /**
     * The options for each filter with how many properties each would show,
     * given the search and the other filters.
     *
     * @param  array<string, mixed>  $filters
     * @return array<string, list<array{value: string, label?: string, count: int}>>
     */
    private function facets(Company $company, array $filters): array
    {
        $count = fn (string $facet, string $column): Collection => $this->filteredQuery($company, $filters, except: $facet)
            ->whereNotNull($column)
            ->groupBy($column)
            ->selectRaw("{$column} as value, count(*) as aggregate")
            ->toBase()
            ->pluck('aggregate', 'value')
            ->map(fn (mixed $aggregate) => (int) $aggregate);

        $typeCounts = $count('types', 'property_type_id');
        $statusCounts = $count('status', 'status');
        $ownershipCounts = $count('ownership', 'ownership_type');

        return [
            // Every active type is offered, plus any retired type still in use.
            'types' => PropertyType::query()
                ->where('is_active', true)
                ->orWhereIn('id', $company->properties()->select('property_type_id'))
                ->orderBy('sort_order')
                ->orderBy('name')
                ->get(['id', 'name', 'slug'])
                ->map(fn (PropertyType $type) => [
                    'value' => $type->slug,
                    'label' => $type->name,
                    'count' => $typeCounts->get($type->id, 0),
                ])
                ->all(),
            'status' => array_map(fn (string $status) => [
                'value' => $status,
                'count' => $statusCounts->get($status, 0),
            ], self::STATUSES),
            'ownership' => array_map(fn (string $ownership) => [
                'value' => $ownership,
                'count' => $ownershipCounts->get($ownership, 0),
            ], self::OWNERSHIP_TYPES),
            'cities' => $count('cities', 'city')
                ->sortKeys()
                ->map(fn (int $aggregate, string $city) => ['value' => $city, 'count' => $aggregate])
                ->values()
                ->all(),
        ];
    }

    /**
     * The properties' rooms, shops and apartments split into occupied and
     * empty (vacant, or in any other status). Needs `withOccupancy()` and
     * `withUnitOccupancy()`.
     *
     * @param  Collection<int, Property>  $properties
     * @return array{occupied: int, empty: int}
     */
    private function unitOccupancy(Collection $properties): array
    {
        $total = fn (string $column) => (int) $properties->sum($column);
        $occupied = $total('occupied_rooms_count') + $total('occupied_shops_count') + $total('occupied_apartments_count');

        return [
            'occupied' => $occupied,
            'empty' => $total('rooms_count') + $total('shops_count') + $total('apartments_count') - $occupied,
        ];
    }

    /**
     * Each property's rent for this month: what the contracts and short-term
     * rentals running here charge a month, what was received this month
     * (contract money shared by each property's part of the rent), and what
     * is still pending of the expected rent.
     *
     * @param  list<int>  $propertyIds
     * @return array<int, array{expected: float, received: float, pending: float}>
     */
    private function rentThisMonth(Company $company, array $propertyIds): array
    {
        $from = CarbonImmutable::today()->startOfMonth();
        $to = $from->endOfMonth();
        ['contracts' => $contractRent, 'shortTerm' => $shortTermRent] = $this->runningRent($propertyIds, $from, $to);

        $received = $this->propertyMoney($company, $from->toDateString(), $to->toDateString())
            ->where('side', 'revenue')
            ->groupBy('property')
            ->map(fn (Collection $money) => $money->sum('amount'));

        return collect($propertyIds)->mapWithKeys(function (int $id) use ($contractRent, $shortTermRent, $received) {
            $expected = round((float) ($contractRent[$id] ?? 0) + (float) ($shortTermRent[$id] ?? 0), 2);
            $paid = round((float) ($received[$id] ?? 0), 2);

            return [$id => ['expected' => $expected, 'received' => $paid, 'pending' => round(max(0, $expected - $paid), 2)]];
        })->all();
    }

    /**
     * What the contracts and the short-term rentals running between `$from`
     * and `$to` charge a month in each property, by property id. Draft
     * contracts and those terminated before `$from` charge nothing.
     *
     * @param  list<int>  $propertyIds
     * @return array{contracts: Collection<int, mixed>, shortTerm: Collection<int, mixed>}
     */
    private function runningRent(array $propertyIds, CarbonImmutable $from, CarbonImmutable $to): array
    {
        return [
            'contracts' => ContractLine::query()
                ->whereIn('property_id', $propertyIds)
                ->whereDate('start_date', '<=', $to)
                ->whereDate('end_date', '>=', $from)
                ->whereHas('contract', fn (Builder $contracts) => $contracts
                    ->whereNot('status', 'draft')
                    ->where(fn (Builder $running) => $running->whereNull('terminated_on')->orWhereDate('terminated_on', '>', $from)))
                ->groupBy('property_id')
                ->selectRaw('property_id, sum(monthly_rate) as total')
                ->pluck('total', 'property_id'),
            'shortTerm' => RoomRental::query()
                ->whereIn('property_id', $propertyIds)
                ->whereDate('start_date', '<=', $to)
                ->where(fn (Builder $running) => $running->whereNull('moved_out_on')->orWhereDate('moved_out_on', '>', $from))
                ->groupBy('property_id')
                ->selectRaw('property_id, sum(monthly_rent) as total')
                ->pluck('total', 'property_id'),
        ];
    }

    /**
     * This month's rent at the property: the estimate, what came in and
     * what is pending (as on the list), the estimate's part from contracts
     * and from short-term rentals, and for a property rented under a
     * running lease what that lease costs a month: nothing while today falls in
     * the landlord's free months.
     *
     * @return array{expected: float, received: float, pending: float, contracts: float, shortTerm: float, landlord: float|null, landlordFree: bool}
     */
    private function rentStatement(Property $property, ?HeadLease $lease): array
    {
        $from = CarbonImmutable::today()->startOfMonth();
        $running = $this->runningRent([$property->id], $from, $from->endOfMonth());

        return [
            ...$this->rentThisMonth($property->company, [$property->id])[$property->id],
            'contracts' => round((float) ($running['contracts'][$property->id] ?? 0), 2),
            'shortTerm' => round((float) ($running['shortTerm'][$property->id] ?? 0), 2),
            'landlord' => $lease?->status === 'active' ? ($lease->isRentFreeOn() ? 0.0 : round((float) $lease->annual_rent / 12, 2)) : null,
            'landlordFree' => $lease?->status === 'active' && $lease->isRentFreeOn(),
        ];
    }

    /**
     * Who rents in the property and how many stay there: the clients
     * holding its units under live or draft contracts or renting its rooms
     * short-term (companies and individuals apart), its contracts by status,
     * the running short-term rentals, and the people living there now (from
     * the number each running contract and rental is for) against the places
     * its rooms in service sleep. The counts are the same for
     * everyone who may see the property, whether or not they may open the
     * rentals themselves.
     *
     * @param  list<array<string, mixed>>  $clients  from clientShares()
     * @param  list<array<string, mixed>>  $contracts  from contracts()
     * @return array{clients: int, companies: int, individuals: int, contracts: array<string, int>, rentals: int, people: int, places: int}
     */
    private function tenancy(Property $property, array $clients, array $contracts): array
    {
        $running = RoomRental::query()
            ->where('property_id', $property->id)
            ->where('status', 'active')
            ->with('client:id,client_type')
            ->get(['id', 'client_id', 'start_date', 'people_count']);
        $renters = collect($clients)
            ->map(fn (array $client) => ['id' => $client['id'], 'type' => $client['type']])
            ->concat($running->pluck('client')->filter()->map(fn (Client $client) => ['id' => $client->id, 'type' => $client->client_type]))
            ->unique('id');
        $statuses = collect($contracts)->countBy('status');

        return [
            'clients' => $renters->count(),
            'companies' => $renters->where('type', 'company')->count(),
            'individuals' => $renters->where('type', 'individual')->count(),
            'contracts' => array_combine(Contract::STATUSES, array_map(fn (string $status) => $statuses->get($status, 0), Contract::STATUSES)),
            'rentals' => $running->count(),
            'people' => collect($contracts)
                ->filter(fn (array $contract) => $contract['status'] === 'active' && $contract['startDate'] <= today()->toDateString() && $contract['endDate'] >= today()->toDateString())
                ->sum('people')
                + $running->filter(fn (RoomRental $rental) => $rental->start_date->lte(today()))->sum('people_count'),
            'places' => (int) $property->rooms()->where('status', 'active')->sum('capacity'),
        ];
    }

    /**
     * The short-term rentals running in the property's rooms, the latest
     * first, each with where its rent stands.
     *
     * @return list<array<string, mixed>>
     */
    private function shortTermRentals(Property $property): array
    {
        return RoomRental::query()
            ->where('property_id', $property->id)
            ->where('status', 'active')
            ->with(RoomRentalController::listRelations())
            ->withSum(['payments as rent_paid' => fn (Builder $payments) => $payments->where('status', 'cleared')->where('purpose', 'rent')], 'amount')
            ->orderByDesc('start_date')
            ->orderByDesc('id')
            ->get()
            ->map(fn (RoomRental $rental) => RoomRentalController::listDetails($rental, $rental->rentStanding()))
            ->all();
    }

    /**
     * The property's electricity and water meters, electricity first, and
     * for those who may see the bills, each meter's bill this month (in the
     * company's time zone) once it is paid.
     *
     * @return array{month: string, showsBills: bool, list: list<array<string, mixed>>}
     */
    private function meters(Property $property): array
    {
        $month = $property->company->localNow()->startOfMonth()->startOfDay();
        $meters = $property->utilityMeters()->inListOrder()->get();
        $showsBills = Gate::allows('utility_bills.view');
        $bills = $showsBills ? collect(UtilityBillController::rows($meters, collect([$month])))->keyBy('meter.id') : collect();

        return [
            'month' => $month->format('Y-m'),
            'showsBills' => $showsBills,
            'list' => $meters->map(fn (UtilityMeter $meter) => [
                'id' => $meter->id,
                ...$meter->only(['kind', 'meter_number', 'account_number', 'provider', 'location']),
                'bill' => ($bill = $bills->get($meter->id)['bill'] ?? null) ? ['amount' => $bill['amount'], 'date' => $bill['date']] : null,
            ])->all(),
        ];
    }

    /**
     * Every head lease of the property, the newest first, with its terms.
     * `$withCheques` adds the deposit given to the landlord, what has been
     * paid, is left to pay and is due next, and every cheque of its
     * schedule.
     *
     * @return list<array<string, mixed>>
     */
    private function leases(Property $property, bool $withCheques): array
    {
        return $property->headLeases()
            ->with([
                'landlord:id,name',
                'renewedFrom:id,lease_number',
                ...($withCheques ? ['cheques' => fn (MorphMany $cheques) => ChequeController::scheduleOrder($cheques)] : []),
            ])
            ->orderByDesc('start_date')
            ->orderByDesc('id')
            ->get()
            ->map(fn (HeadLease $lease) => HeadLeaseController::scheduleDetails($lease->setRelation('property', $property), $withCheques))
            ->all();
    }

    /**
     * What the property earned and spent in each of the last twelve
     * months, this one included, and over them all by kind (see
     * ReadsPropertyMoney).
     *
     * @return array{from: string, to: string, months: list<array{month: string, income: float, expenses: float}>, income: array<string, float>, expenses: array<string, float>}
     */
    private function moneyOverYear(Property $property): array
    {
        $from = CarbonImmutable::today()->startOfMonth()->subMonths(11);
        $to = CarbonImmutable::today()->endOfMonth();
        $money = $this->propertyMoney($property->company, $from->toDateString(), $to->toDateString())->where('property', $property->id);
        $total = fn (Collection $rows) => round((float) $rows->sum('amount'), 2);
        $byKind = fn (string $side) => collect(self::MONEY_KINDS[$side])->mapWithKeys(fn (string $kind) => [$kind => $total($money->where('kind', $kind))])->all();

        return [
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'months' => collect(range(0, 11))->map(function (int $offset) use ($from, $money, $total) {
                $month = $from->addMonths($offset)->format('Y-m');
                $inMonth = $money->filter(fn (array $row) => str_starts_with($row['date'], $month));

                return ['month' => $month, 'income' => $total($inMonth->where('side', 'revenue')), 'expenses' => $total($inMonth->where('side', 'expense'))];
            })->all(),
            'income' => $byKind('revenue'),
            'expenses' => $byKind('expense'),
        ];
    }

    /**
     * How the property is looked after: how many reported problems are
     * open, being worked on and were fixed this year, and its maintenance
     * contracts running or about to start. Each part only for those who may
     * see it; null for someone who may see neither.
     *
     * @return array{jobs: array{open: int, inProgress: int, fixedThisYear: int}|null, contracts: list<array<string, mixed>>}|null
     */
    private function upkeep(Property $property): ?array
    {
        $mayViewJobs = Gate::allows('maintenance.view');
        $services = array_values(array_filter(MaintenanceContract::SERVICES, fn (string $service) => Gate::any(["amc_{$service}.view", 'amc_visits.view'])));

        if (! $mayViewJobs && $services === []) {
            return null;
        }

        $jobs = fn (string $stage) => MaintenanceJob::query()->where('property_id', $property->id)->inStage($stage);

        return [
            'jobs' => $mayViewJobs ? [
                'open' => $jobs('open')->count(),
                'inProgress' => $jobs('in_progress')->count(),
                'fixedThisYear' => $jobs('completed')->whereYear('completed_on', today()->year)->count(),
            ] : null,
            'contracts' => MaintenanceContract::query()
                ->where('property_id', $property->id)
                ->whereIn('service', $services)
                ->inState(['upcoming', 'active', 'expiring'])
                ->with('visits')
                ->orderBy('start_date')
                ->get()
                ->sortBy(fn (MaintenanceContract $contract) => array_search($contract->service, MaintenanceContract::SERVICES, true))
                ->map(fn (MaintenanceContract $contract) => [
                    'id' => $contract->id,
                    'number' => $contract->contract_number,
                    'service' => $contract->service,
                    'vendor' => $contract->vendor_name,
                    'state' => $contract->state(),
                    'startsOn' => $contract->start_date->toDateString(),
                    'endsOn' => $contract->end_date->toDateString(),
                    'value' => (float) $contract->contract_value,
                    'nextVisitOn' => $contract->nextVisitOn()?->toDateString(),
                ])
                ->values()
                ->all(),
        ];
    }

    /**
     * Headline figures for the whole portfolio, ignoring the filters.
     *
     * @return array<string, mixed>
     */
    private function summary(Company $company): array
    {
        $properties = $company->properties()
            ->select(['properties.id', 'status', 'ownership_type'])
            ->withOccupancy()
            ->withUnitOccupancy()
            ->get();

        return [
            'properties' => $properties->count(),
            'active' => $properties->where('status', 'active')->count(),
            'owned' => $properties->where('ownership_type', 'owned')->count(),
            'leased' => $properties->where('ownership_type', 'leased')->count(),
            'rooms' => (int) $properties->sum('rooms_count'),
            'shops' => (int) $properties->sum('shops_count'),
            'apartments' => (int) $properties->sum('apartments_count'),
            'unitOccupancy' => $this->unitOccupancy($properties),
            'roomOccupancy' => Room::occupancyBreakdown(
                (int) $properties->sum('rooms_count'),
                (int) $properties->sum('occupied_rooms_count'),
                (int) $properties->sum('available_rooms_count'),
            ),
            'rentRoll' => (float) $properties->sum('rent_roll'),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function propertyDetails(Property $property): array
    {
        return [
            'id' => $property->id,
            'name' => $property->name,
            'code' => $property->code,
            'type' => $property->propertyType?->name,
            'typeSlug' => $property->propertyType?->slug,
            'coverImageUrl' => $property->cover_image_url,
            'status' => $property->status,
            'ownership' => $property->ownership_type,
            'city' => $property->city,
            'area' => $property->area,
            'address' => $property->address,
            'buildingName' => $property->building_name,
            'makaniNumber' => $property->makani_number,
            'mapUrl' => $property->map_url,
            'contactName' => $property->contact_person_name,
            'contactPhone' => $property->contact_person_phone,
            'landlordName' => $property->landlord?->name,
            'leaseStartsOn' => $property->lease_start_date?->toDateString(),
            'leaseEndsOn' => $property->lease_end_date?->toDateString(),
            'leaseDaysLeft' => $property->lease_end_date === null ? null : (int) today()->diffInDays($property->lease_end_date, false),
            'rooms' => $property->rooms_count,
            'roomOccupancy' => Room::occupancyBreakdown((int) $property->rooms_count, (int) $property->occupied_rooms_count, (int) $property->available_rooms_count),
            'unitCounts' => [
                'rooms' => (int) $property->rooms_count,
                'shops' => (int) $property->shops_count,
                'apartments' => (int) $property->apartments_count,
            ],
            'unitOccupancy' => Room::occupancyBreakdown(
                (int) $property->rooms_count + (int) $property->shops_count + (int) $property->apartments_count,
                (int) $property->occupied_rooms_count + (int) $property->occupied_shops_count + (int) $property->occupied_apartments_count,
                (int) $property->available_rooms_count + (int) $property->available_shops_count + (int) $property->available_apartments_count,
            ),
            'rentRoll' => (float) $property->rent_roll,
        ];
    }
}
