<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\ListsRecords;
use App\Http\Requests\AddOccupantsRequest;
use App\Http\Requests\OccupantRequest;
use App\Http\Requests\PlaceOccupantRequest;
use App\Models\Company;
use App\Models\Contract;
use App\Models\Occupant;
use App\Models\RoomRental;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Occupants: the people who actually live in the camp, each on a company's
 * contract or a short-term rental, up to the number of people it is for.
 * They are added to an agreement by name (several at once), moved between
 * agreements and taken off; nobody checks in or out.
 */
class OccupantController extends Controller
{
    use ListsRecords;

    /**
     * List everyone, with the contract or rental they live under, filtered
     * by agreement and by property.
     */
    public function index(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Occupants/Index', ['company' => null]);
        }

        $filters = $this->listFilters($request, ['agreements' => null, 'properties' => null]);

        return Inertia::render('Occupants/Index', [
            'company' => ['currency' => $company->default_currency],
            'filters' => $filters,
            'facets' => [
                'agreements' => $this->agreementFacet($company, $filters),
                'properties' => $this->propertyFacet($company, $filters),
            ],
            'summary' => $this->summary($company),
            // Where an occupant can be moved, offered to those allowed to.
            'agreements' => $request->user()->can('occupants.edit') ? $this->placeableAgreements($company) : [],
            'occupants' => $this->filteredQuery($company, $filters)
                ->with($this->agreementRelations())
                ->orderBy('full_name')
                ->paginate($filters['perPage'])
                ->withQueryString()
                ->through(fn (Occupant $occupant) => $this->details($occupant)),
        ]);
    }

    /**
     * The form for adding people to a contract or rental, with that
     * agreement chosen already when coming from its page.
     */
    public function create(Request $request): Response
    {
        $company = $this->currentCompany($request);
        $agreements = $this->placeableAgreements($company);
        $chosen = $request->string('agreement')->toString();

        return Inertia::render('Occupants/Form', [
            'occupant' => null,
            'agreements' => $agreements,
            'chosenAgreement' => collect($agreements)->contains('value', $chosen) ? $chosen : null,
            'returnToAgreement' => $request->boolean('back'),
            'idTypes' => Occupant::ID_TYPES,
            'maxPeople' => AddOccupantsRequest::MAX_PEOPLE,
        ]);
    }

    /**
     * Add everyone entered to the chosen agreement, refusing them all if it
     * has no room left for every one.
     */
    public function store(AddOccupantsRequest $request): RedirectResponse
    {
        $agreement = $request->agreement();
        $people = $request->validated('people');

        DB::transaction(function () use ($agreement, $people) {
            Occupant::ensureRoomOn($agreement, count($people), 'people');

            foreach ($people as $person) {
                (new Occupant($person))->forceFill([
                    'company_id' => $agreement->company_id,
                    'contract_id' => $agreement instanceof Contract ? $agreement->id : null,
                    'room_rental_id' => $agreement instanceof RoomRental ? $agreement->id : null,
                ])->save();
            }
        });

        $added = count($people) === 1 ? $people[0]['full_name'].' was' : count($people).' people were';
        $message = "{$added} added to {$this->numberOf($agreement)} ({$this->placedOf($agreement)}).";

        return $request->boolean('return_to_agreement')
            ? to_route($agreement instanceof Contract ? 'contracts.show' : 'rentals.show', $agreement)->with('success', $message)
            : to_route('occupants.index', ['agreements' => [$this->valueOf($agreement)]])->with('success', $message);
    }

    /**
     * The form for changing a person's details and where they live.
     */
    public function edit(Request $request, Occupant $occupant): Response
    {
        $this->ensureSameCompany($request, $occupant);
        $occupant->load($this->agreementRelations());

        $agreements = collect($this->placeableAgreements($occupant->company));

        // An occupant on an agreement that has ended since can stay on it.
        if ($occupant->agreement() && ! $agreements->contains('value', $occupant->agreementValue())) {
            $agreements->push($this->agreementOption($occupant->agreement()->loadCount('occupants')));
        }

        return Inertia::render('Occupants/Form', [
            'occupant' => [
                ...$this->details($occupant),
                ...$occupant->only(['full_name', 'phone', 'id_type', 'id_number', 'nationality', 'employee_number', 'notes']),
                'agreement' => $occupant->agreementValue(),
            ],
            'agreements' => $agreements->values()->all(),
            'chosenAgreement' => null,
            'returnToAgreement' => false,
            'idTypes' => Occupant::ID_TYPES,
            'maxPeople' => 1,
        ]);
    }

    /**
     * Save a person's details, moving them when another agreement is chosen.
     */
    public function update(OccupantRequest $request, Occupant $occupant): RedirectResponse
    {
        DB::transaction(function () use ($request, $occupant) {
            if (($request->input('agreement') ?: null) !== $occupant->agreementValue()) {
                $occupant->placeOn($request->agreement());
            }

            $occupant->update($request->safe()->except('agreement'));
        });

        return to_route('occupants.index')->with('success', "{$occupant->full_name} was updated.");
    }

    /**
     * Move a person to another contract or rental, or take them off theirs.
     */
    public function place(PlaceOccupantRequest $request, Occupant $occupant): RedirectResponse
    {
        $agreement = $request->agreement();
        $occupant->placeOn($agreement);

        if ($agreement === null) {
            return back()->with('success', "{$occupant->full_name} was taken off their contract.");
        }

        return back()->with('success', "{$occupant->full_name} now lives under {$this->numberOf($agreement)} ({$this->placedOf($agreement)}).");
    }

    /**
     * Remove a person altogether.
     */
    public function destroy(Request $request, Occupant $occupant): RedirectResponse
    {
        $this->ensureSameCompany($request, $occupant);
        $occupant->delete();

        return back()->with('success', "{$occupant->full_name} was removed.");
    }

    /**
     * The people living under a contract or short-term rental, for its page.
     *
     * @return list<array<string, mixed>>
     */
    public static function ofAgreement(Contract|RoomRental $agreement): array
    {
        return $agreement->occupants()
            ->orderBy('full_name')
            ->get(['id', 'full_name', 'phone', 'id_type', 'id_number', 'nationality', 'employee_number'])
            ->map(fn (Occupant $occupant) => [
                'id' => $occupant->id,
                'name' => $occupant->full_name,
                'phone' => $occupant->phone,
                'idType' => $occupant->id_type,
                'idNumber' => $occupant->id_number,
                'nationality' => $occupant->nationality,
                'employeeNumber' => $occupant->employee_number,
            ])
            ->all();
    }

    /**
     * A person as the list and the form show them.
     *
     * @return array<string, mixed>
     */
    private function details(Occupant $occupant): array
    {
        $agreement = $occupant->agreement();

        return [
            'id' => $occupant->id,
            'name' => $occupant->full_name,
            'phone' => $occupant->phone,
            'idType' => $occupant->id_type,
            'idNumber' => $occupant->id_number,
            'nationality' => $occupant->nationality,
            'employeeNumber' => $occupant->employee_number,
            'livesUnder' => $agreement === null ? null : [
                'value' => $this->valueOf($agreement),
                'kind' => $agreement instanceof Contract ? 'contract' : 'rental',
                'id' => $agreement->id,
                'number' => $this->numberOf($agreement),
                'client' => $agreement->client?->only(['id', 'name', 'client_type']),
                'properties' => $this->propertiesOf($agreement),
                'isRunning' => $occupant->isLivingHere(),
            ],
        ];
    }

    /**
     * The relations details() reads, for eager loading.
     *
     * @return list<string>
     */
    private function agreementRelations(): array
    {
        return [
            'contract:id,company_id,contract_number,client_id,status,start_date,end_date',
            'contract.client:id,name,client_type',
            'contract.lines:id,contract_id,property_id',
            'contract.lines.property:id,name',
            'roomRental:id,company_id,rental_number,client_id,property_id,status,start_date',
            'roomRental.client:id,name,client_type',
            'roomRental.property:id,name',
        ];
    }

    /**
     * The running contracts and short-term rentals people can be put on,
     * with how many people each is for and how many are on it already.
     *
     * @return list<array<string, mixed>>
     */
    private function placeableAgreements(Company $company): array
    {
        $contracts = Occupant::placeableAgreements($company->id, 'contract')
            ->with(['client:id,name,client_type', 'lines.property:id,name'])
            ->withCount('occupants')
            ->orderBy('contract_number')
            ->get();

        $rentals = Occupant::placeableAgreements($company->id, 'rental')
            ->with(['client:id,name,client_type', 'property:id,name'])
            ->withCount('occupants')
            ->orderBy('rental_number')
            ->get();

        return $contracts->concat($rentals)
            ->map(fn (Contract|RoomRental $agreement) => $this->agreementOption($agreement))
            ->values()
            ->all();
    }

    /**
     * One choice in the agreement pickers. Needs `occupants_count`.
     *
     * @return array<string, mixed>
     */
    private function agreementOption(Contract|RoomRental $agreement): array
    {
        return [
            'value' => $this->valueOf($agreement),
            'kind' => $agreement instanceof Contract ? 'contract' : 'rental',
            'number' => $this->numberOf($agreement),
            'client' => $agreement->client?->name,
            'properties' => $this->propertiesOf($agreement),
            'people' => $agreement->people_count,
            'placed' => (int) $agreement->occupants_count,
        ];
    }

    /**
     * The agreement filter: each contract or rental the listed people live
     * under, with how many, then those on none.
     *
     * @param  array<string, mixed>  $filters
     * @return list<array{value: string, label: string, count: int}>
     */
    private function agreementFacet(Company $company, array $filters): array
    {
        $listed = fn () => $this->filteredQuery($company, $filters, except: 'agreements');
        $byContract = $this->countBy($listed(), 'contract_id');
        $byRental = $this->countBy($listed(), 'room_rental_id');
        $onNone = $listed()->whereNull('contract_id')->whereNull('room_rental_id')->count();

        $contracts = Contract::query()->whereKey($byContract->keys())->with('client:id,name')->orderBy('contract_number')->get(['id', 'contract_number', 'client_id'])
            ->map(fn (Contract $contract) => ['value' => "contract:{$contract->id}", 'label' => "{$contract->contract_number} · {$contract->client?->name}", 'count' => $byContract->get($contract->id, 0)]);
        $rentals = RoomRental::query()->whereKey($byRental->keys())->with('client:id,name')->orderBy('rental_number')->get(['id', 'rental_number', 'client_id'])
            ->map(fn (RoomRental $rental) => ['value' => "rental:{$rental->id}", 'label' => "{$rental->rental_number} · {$rental->client?->name}", 'count' => $byRental->get($rental->id, 0)]);

        return $contracts->concat($rentals)
            ->when($onNone > 0 || in_array('none', $filters['agreements'], true), fn (Collection $options) => $options->push(['value' => 'none', 'label' => '', 'count' => $onNone]))
            ->values()
            ->all();
    }

    /**
     * The property filter: each property the listed people live at, with how many.
     *
     * @param  array<string, mixed>  $filters
     * @return list<array{value: string, label: string, count: int}>
     */
    private function propertyFacet(Company $company, array $filters): array
    {
        $listed = $this->filteredQuery($company, $filters, except: 'properties')->select('occupants.id');
        $viaContracts = DB::table('occupants')
            ->join('contract_lines', 'contract_lines.contract_id', '=', 'occupants.contract_id')
            ->whereIn('occupants.id', $listed)
            ->select('occupants.id as occupant_id', 'contract_lines.property_id');
        $viaRentals = DB::table('occupants')
            ->join('room_rentals', 'room_rentals.id', '=', 'occupants.room_rental_id')
            ->whereIn('occupants.id', $listed)
            ->select('occupants.id as occupant_id', 'room_rentals.property_id');
        $counts = DB::query()
            ->fromSub($viaContracts->union($viaRentals), 'homes')
            ->groupBy('property_id')
            ->selectRaw('property_id, count(distinct occupant_id) as aggregate')
            ->pluck('aggregate', 'property_id');

        return $company->properties()
            ->whereKey($counts->keys()->merge(array_map('intval', $filters['properties']))->unique()->all())
            ->orderBy('name')
            ->get(['id', 'name'])
            ->map(fn ($property) => ['value' => (string) $property->id, 'label' => $property->name, 'count' => (int) $counts->get($property->id, 0)])
            ->all();
    }

    /**
     * The headline numbers: everyone on file, those living under a running
     * agreement, the places running agreements still have without a name,
     * and those taken off every agreement.
     *
     * @return array<string, int>
     */
    private function summary(Company $company): array
    {
        $running = $company->contracts()->runningOn()->withCount('occupants')->get(['id', 'people_count'])
            ->concat($company->roomRentals()->runningOn()->withCount('occupants')->get(['id', 'people_count']));

        return [
            'occupants' => $company->occupants()->count(),
            'living' => (int) $running->sum('occupants_count'),
            'people' => (int) $running->sum('people_count'),
            'unnamed' => (int) $running->sum(fn (Contract|RoomRental $agreement) => max(0, $agreement->people_count - $agreement->occupants_count)),
            'unplaced' => $company->occupants()->whereNull('contract_id')->whereNull('room_rental_id')->count(),
        ];
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return HasMany<Occupant, Company>
     */
    private function filteredQuery(Company $company, array $filters, ?string $except = null): HasMany
    {
        $search = $filters['search'];

        return $company->occupants()
            ->when($search !== '', fn (Builder $query) => $query->where(fn (Builder $query) => $query
                ->whereLike('full_name', "%{$search}%")
                ->orWhereLike('id_number', "%{$search}%")
                ->orWhereLike('employee_number', "%{$search}%")
                ->orWhereLike('phone', "%{$search}%")
                ->orWhereLike('nationality', "%{$search}%")
                ->orWhereHas('contract', fn (Builder $contracts) => $contracts->whereLike('contract_number', "%{$search}%")
                    ->orWhereHas('client', fn (Builder $clients) => $clients->whereLike('name', "%{$search}%")))
                ->orWhereHas('roomRental', fn (Builder $rentals) => $rentals->whereLike('rental_number', "%{$search}%")
                    ->orWhereHas('client', fn (Builder $clients) => $clients->whereLike('name', "%{$search}%")))))
            ->when($except !== 'agreements' && $filters['agreements'] !== [], fn (Builder $query) => $this->whereLivesUnder($query, $filters['agreements']))
            ->when($except !== 'properties' && $filters['properties'] !== [], fn (Builder $query) => $this->whereLivesAt($query, array_map('intval', $filters['properties'])));
    }

    /**
     * People on any of the chosen agreements ("contract:{id}",
     * "rental:{id}"), or on none ("none").
     *
     * @param  Builder<Occupant>  $query
     * @param  list<string>  $chosen
     */
    private function whereLivesUnder(Builder $query, array $chosen): void
    {
        $ids = fn (string $kind) => collect($chosen)
            ->filter(fn (string $value) => str_starts_with($value, "{$kind}:"))
            ->map(fn (string $value) => (int) substr($value, strlen($kind) + 1))
            ->values()
            ->all();

        $query->where(fn (Builder $query) => $query
            ->whereIn('contract_id', $ids('contract'))
            ->orWhereIn('room_rental_id', $ids('rental'))
            ->when(in_array('none', $chosen, true), fn (Builder $query) => $query->orWhere(fn (Builder $none) => $none
                ->whereNull('contract_id')
                ->whereNull('room_rental_id'))));
    }

    /**
     * People living under an agreement at any of `$propertyIds`.
     *
     * @param  Builder<Occupant>  $query
     * @param  list<int>  $propertyIds
     */
    private function whereLivesAt(Builder $query, array $propertyIds): void
    {
        $query->where(fn (Builder $query) => $query
            ->whereHas('contract.lines', fn (Builder $lines) => $lines->whereIn('property_id', $propertyIds))
            ->orWhereHas('roomRental', fn (Builder $rentals) => $rentals->whereIn('property_id', $propertyIds)));
    }

    /**
     * The names of the properties an agreement's units are at.
     *
     * @return list<string>
     */
    private function propertiesOf(Contract|RoomRental $agreement): array
    {
        return $agreement instanceof Contract
            ? $agreement->lines->pluck('property.name')->filter()->unique()->values()->all()
            : array_values(array_filter([$agreement->property?->name]));
    }

    private function valueOf(Contract|RoomRental $agreement): string
    {
        return ($agreement instanceof Contract ? 'contract:' : 'rental:').$agreement->id;
    }

    private function numberOf(Contract|RoomRental $agreement): string
    {
        return (string) $agreement->getAttribute($agreement::NUMBER_COLUMN);
    }

    /**
     * "3 of 16 people", for the messages after a change.
     */
    private function placedOf(Contract|RoomRental $agreement): string
    {
        return "{$agreement->occupants()->count()} of {$agreement->people_count} people";
    }
}
