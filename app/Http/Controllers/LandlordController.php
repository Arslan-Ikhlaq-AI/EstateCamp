<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\ListsRecords;
use App\Http\Requests\LandlordRequest;
use App\Models\Cheque;
use App\Models\Company;
use App\Models\HeadLease;
use App\Models\Landlord;
use App\Models\Property;
use App\Models\PropertyDocument;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

class LandlordController extends Controller
{
    use ListsRecords;

    /**
     * List the company's landlords with their running leases.
     */
    public function index(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Landlords/Index', ['company' => null]);
        }

        $filters = $this->listFilters($request, ['types' => Landlord::TYPES]);
        $activeLeases = fn (Builder $leases) => $leases->where('status', 'active');

        return Inertia::render('Landlords/Index', [
            'company' => ['currency' => $company->default_currency],
            'filters' => $filters,
            'facets' => [
                'types' => $this->facetOptions(Landlord::TYPES, $this->countBy($this->filteredQuery($company, $filters, except: 'types'), 'landlord_type')),
            ],
            'summary' => $this->summary($company),
            'landlords' => $this->filteredQuery($company, $filters)
                ->withCount(['headLeases as active_leases_count' => $activeLeases])
                ->withSum(['headLeases as active_annual_rent' => $activeLeases], 'annual_rent')
                ->orderBy('name')
                ->paginate($filters['perPage'])
                ->withQueryString()
                ->through(fn (Landlord $landlord) => [
                    'id' => $landlord->id,
                    'name' => $landlord->name,
                    'type' => $landlord->landlord_type,
                    'contactPerson' => $landlord->contact_person_name,
                    'phone' => $landlord->phone,
                    'email' => $landlord->email,
                    'activeLeases' => $landlord->active_leases_count,
                    'annualRent' => (float) $landlord->active_annual_rent,
                ]),
        ]);
    }

    /**
     * Show the form for adding a landlord.
     */
    public function create(Request $request): Response
    {
        $this->currentCompany($request);

        return Inertia::render('Landlords/Form', ['landlord' => null, 'types' => Landlord::TYPES]);
    }

    /**
     * Save a new landlord and go back to the list.
     */
    public function store(LandlordRequest $request): RedirectResponse
    {
        $landlord = $this->currentCompany($request)->landlords()->create($request->validated());

        return to_route('landlords.index')->with('success', "{$landlord->name} was added.");
    }

    /**
     * Everything about a landlord: who they are, how to reach and pay them,
     * the properties leased from them, what has been paid and is left to
     * pay across their leases, every lease with all of its cheques (which
     * can be paid, recorded, cancelled or replaced in place) and the
     * documents filed under those leases. Cheques and money come only to
     * those who may open the lease or cheque pages.
     */
    public function show(Request $request, Landlord $landlord): Response
    {
        $this->ensureSameCompany($request, $landlord);

        $mayViewCheques = Gate::any(['head_leases.view', 'cheques.view']);
        $leases = $landlord->headLeases()
            ->with([
                'property:id,name,code',
                'renewedFrom:id,lease_number',
                ...($mayViewCheques ? ['cheques' => fn (MorphMany $cheques) => ChequeController::scheduleOrder($cheques)] : []),
            ])
            ->orderByDesc('start_date')
            ->orderByDesc('id')
            ->get()
            ->each(fn (HeadLease $lease) => $lease->setRelation('landlord', $landlord));
        $activeLeases = $leases->where('status', 'active');

        return Inertia::render('Landlords/Show', [
            'currency' => $landlord->company->default_currency,
            'landlord' => [
                'id' => $landlord->id,
                ...$landlord->only([
                    'name', 'landlord_type', 'contact_person_name', 'email', 'phone', 'trade_license_number', 'id_number',
                    'tax_registration_number', 'bank_name', 'account_name', 'iban', 'address', 'notes',
                ]),
                'createdAt' => $landlord->created_at?->toDateString(),
            ],
            'rent' => [
                'activeLeases' => $activeLeases->count(),
                'annualRent' => (float) $activeLeases->sum('annual_rent'),
                'deposits' => (float) $activeLeases->sum('security_deposit'),
            ],
            'money' => $mayViewCheques ? $this->money($leases->flatMap->cheques) : null,
            'properties' => $landlord->properties()
                ->orderBy('name')
                ->get(['id', 'name', 'code', 'city', 'status'])
                ->map(fn (Property $property) => $property->only(['id', 'name', 'code', 'city', 'status'])),
            'leases' => $leases->map(fn (HeadLease $lease) => HeadLeaseController::scheduleDetails($lease, $mayViewCheques)),
            'documents' => PropertyDocument::query()
                ->whereIn('head_lease_id', $leases->modelKeys())
                ->with('headLease:id,lease_number')
                ->orderBy('id')
                ->get()
                ->map(fn (PropertyDocument $document) => [
                    'id' => $document->id,
                    ...$document->only(['document_type', 'title', 'document_number', 'file_url', 'head_lease_id']),
                    'expires_on' => $document->expires_on?->toDateString(),
                    'lease_number' => $document->headLease?->lease_number,
                ]),
            'chequeStatuses' => $mayViewCheques ? ChequeController::statusOptions() : [],
            'banks' => $mayViewCheques ? ChequeController::knownBanks($landlord->company) : [],
        ]);
    }

    /**
     * Show the form for editing a landlord.
     */
    public function edit(Request $request, Landlord $landlord): Response
    {
        $this->ensureSameCompany($request, $landlord);

        return Inertia::render('Landlords/Form', [
            'landlord' => [
                'id' => $landlord->id,
                ...$landlord->only([
                    'landlord_type', 'name', 'contact_person_name', 'email', 'phone', 'trade_license_number', 'id_number',
                    'tax_registration_number', 'bank_name', 'account_name', 'iban', 'address', 'notes',
                ]),
            ],
            'types' => Landlord::TYPES,
        ]);
    }

    /**
     * Save changes to a landlord and go back to the list.
     */
    public function update(LandlordRequest $request, Landlord $landlord): RedirectResponse
    {
        $landlord->update($request->validated());

        return to_route('landlords.index')->with('success', "{$landlord->name} was updated.");
    }

    /**
     * The company's landlords narrowed by the search and filters, leaving out
     * the filter named in `$except`.
     *
     * @param  array<string, mixed>  $filters
     * @return HasMany<Landlord, Company>
     */
    private function filteredQuery(Company $company, array $filters, ?string $except = null): HasMany
    {
        $search = $filters['search'];

        return $company->landlords()
            ->when($search !== '', fn (Builder $query) => $query->where(fn (Builder $query) => $query
                ->whereLike('name', "%{$search}%")
                ->orWhereLike('contact_person_name', "%{$search}%")
                ->orWhereLike('email', "%{$search}%")
                ->orWhereLike('phone', "%{$search}%")))
            ->when($except !== 'types' && $filters['types'] !== [], fn (Builder $query) => $query->whereIn('landlord_type', $filters['types']));
    }

    /**
     * What the landlord's cheques come to across all their leases (see
     * HeadLeaseController::chequeFigures()), with what was paid this year
     * and the bounced cheques not yet replaced.
     *
     * @param  Collection<int, Cheque>  $cheques
     * @return array<string, mixed>
     */
    private function money(Collection $cheques): array
    {
        return [
            ...HeadLeaseController::chequeFigures($cheques),
            'paidThisYear' => (float) $cheques->where('status', 'cleared')->filter(fn (Cheque $cheque) => $cheque->cleared_on?->year === today()->year)->sum('amount'),
            'bounced' => $cheques->filter(fn (Cheque $cheque) => $cheque->status === 'bounced' && $cheque->replacement === null)->count(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function summary(Company $company): array
    {
        $activeLeases = $company->headLeases()->where('status', 'active');
        $nextPayment = $company->cheques()
            ->where('direction', 'issued')
            ->whereIn('status', ['pending', 'issued'])
            ->whereHasMorph('chequeable', [HeadLease::class], fn (Builder $leases) => $leases->where('status', 'active'))
            ->with('chequeable.landlord:id,name')
            ->orderBy('cheque_date')
            ->first();

        return [
            'landlords' => $company->landlords()->count(),
            'activeLeases' => (clone $activeLeases)->count(),
            'annualRent' => (float) (clone $activeLeases)->sum('annual_rent'),
            'nextPayment' => $nextPayment ? [
                'dueDate' => $nextPayment->cheque_date->toDateString(),
                'amount' => (float) $nextPayment->amount,
                'landlord' => $nextPayment->chequeable->landlord->name,
            ] : null,
        ];
    }
}
