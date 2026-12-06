<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\ListsRecords;
use App\Http\Requests\ClientRequest;
use App\Models\Cheque;
use App\Models\Client;
use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractDocument;
use App\Models\ContractLine;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\RoomRental;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class ClientController extends Controller
{
    use ListsRecords;

    /**
     * List the companies the operator has contracts with: their contracts,
     * the people living under them and what they owe. People renting for
     * themselves are listed under Individuals.
     */
    public function index(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Clients/Index', ['company' => null]);
        }

        $filters = $this->listFilters($request, ['status' => Client::STATUSES]);

        return Inertia::render('Clients/Index', [
            'company' => ['currency' => $company->default_currency],
            'filters' => $filters,
            'facets' => [
                'status' => $this->facetOptions(Client::STATUSES, $this->countBy($this->filteredQuery($company, $filters, except: 'status'), 'status')),
            ],
            'summary' => $this->summary($company),
            'clients' => $this->filteredQuery($company, $filters)
                ->withCount(['contracts as active_contracts_count' => fn (Builder $contracts) => $contracts->where('status', 'active')])
                ->withSum(['contracts as contract_people' => fn (Builder $contracts) => $contracts->runningOn()], 'people_count')
                ->withSum(['roomRentals as rental_people' => fn (Builder $rentals) => $rentals->runningOn()], 'people_count')
                ->withCount(['contractOccupants', 'rentalOccupants'])
                ->withSum(['invoices as balance' => fn (Builder $invoices) => $invoices->whereNot('status', 'void')], DB::raw('total - amount_paid'))
                ->orderBy('name')
                ->paginate($filters['perPage'])
                ->withQueryString()
                ->through(fn (Client $client) => [
                    'id' => $client->id,
                    'name' => $client->name,
                    'type' => $client->client_type,
                    'status' => $client->status,
                    'contactPerson' => $client->contact_person_name,
                    'phone' => $client->phone,
                    'email' => $client->email,
                    'activeContracts' => $client->active_contracts_count,
                    'people' => (int) $client->contract_people + (int) $client->rental_people,
                    'occupants' => $client->contract_occupants_count + $client->rental_occupants_count,
                    'balance' => round((float) $client->balance, 2),
                ]),
        ]);
    }

    /**
     * Show the form for adding a client: a company, or a person with
     * `?type=individual`.
     */
    public function create(Request $request): Response
    {
        $this->currentCompany($request);

        return Inertia::render('Clients/Form', [
            'client' => null,
            'defaultType' => $request->query('type') === 'individual' ? 'individual' : 'company',
            ...$this->formOptions(),
        ]);
    }

    /**
     * Save a new client.
     */
    public function store(ClientRequest $request): RedirectResponse
    {
        $client = $this->currentCompany($request)->clients()->create($request->clientAttributes());

        return to_route('clients.show', $client)->with('success', "{$client->name} was added.");
    }

    /**
     * Show a client with their contracts, how many people live under them,
     * and their invoices and payments.
     */
    public function show(Request $request, Client $client): Response
    {
        $this->ensureSameCompany($request, $client);

        $contracts = $client->contracts()
            ->with('lines.room:id,capacity')
            ->withSum(['invoices as balance' => fn (Builder $invoices) => $invoices->whereNot('status', 'void')], DB::raw('total - amount_paid'))
            ->orderByDesc('start_date')
            ->get()
            ->each(fn (Contract $contract) => $contract->setRelation('client', $client));
        $invoices = $client->invoices()->with('contract:id,contract_number')->orderByDesc('issue_date')->orderByDesc('id')->limit(12)->get();
        $payments = $client->payments()->orderByDesc('received_on')->orderByDesc('id')->limit(8)->get();
        $holdings = ContractLine::query()
            ->whereDate('end_date', '>=', today())
            ->whereHas('contract', fn (Builder $contracts) => $contracts->where('client_id', $client->id)->whereIn('status', ['draft', 'active']))
            ->with(['property:id,name,code', 'room:id,room_number,capacity,block,floor_number', 'apartment:id,apartment_number', 'shop:id,shop_number', 'contract:id,contract_number,status,people_count'])
            ->orderBy('property_id')
            ->orderBy('id')
            ->get();
        $cheques = fn () => Cheque::query()
            ->where('chequeable_type', (new Contract)->getMorphClass())
            ->whereIn('chequeable_id', $contracts->modelKeys());
        $upcomingCheques = $cheques()
            ->whereIn('status', ['pending', 'received', 'deposited', 'bounced'])
            ->whereDoesntHave('replacement')
            ->with(ChequeController::detailRelations())
            ->orderByRaw("case status when 'bounced' then 0 when 'deposited' then 1 when 'received' then 2 else 3 end")
            ->orderBy('cheque_date')
            ->limit(10)
            ->get();
        $documents = ContractDocument::query()
            ->whereHas('contract', fn (Builder $contracts) => $contracts->where('client_id', $client->id))
            ->with('contract:id,contract_number')
            ->orderByDesc('id')
            ->get();

        return Inertia::render('Clients/Show', [
            'currency' => $client->company->default_currency,
            'client' => [
                'id' => $client->id,
                ...$client->only([
                    'name', 'client_type', 'contact_person_name', 'email', 'phone', 'trade_license_number', 'tax_registration_number',
                    'id_type', 'id_number', 'nationality', 'address', 'status', 'notes',
                ]),
                'balance' => $client->outstandingBalance(),
                // People living under the client's contracts and rentals today.
                'people' => (int) $client->contracts()->runningOn()->sum('people_count') + (int) $client->roomRentals()->runningOn()->sum('people_count'),
            ],
            'contracts' => $contracts->map(fn (Contract $contract) => ContractController::listDetails($contract)),
            'holdings' => $holdings->map(fn (ContractLine $line) => [
                ...ContractController::lineDetails($line),
                'capacity' => $line->capacity(),
                'contract' => ['id' => $line->contract->id, 'number' => $line->contract->contract_number, 'status' => $line->contract->status, 'people' => $line->contract->people_count],
            ]),
            'documents' => $documents->map(fn (ContractDocument $document) => [
                ...ContractController::documentDetails($document),
                'contract' => ['id' => $document->contract->id, 'number' => $document->contract->contract_number],
            ]),
            'invoices' => $invoices->map(fn (Invoice $invoice) => InvoiceController::listDetails($invoice)),
            'cheques' => $upcomingCheques->map(fn (Cheque $cheque) => ChequeController::details($cheque)),
            'chequeTotals' => [
                'inHand' => round((float) $cheques()->whereIn('status', ['received', 'deposited'])->sum('amount'), 2),
                'clearedThisYear' => round((float) $cheques()->where('status', 'cleared')->whereYear('cleared_on', today()->year)->sum('amount'), 2),
                'toCollect' => $cheques()->where('status', 'pending')->whereDate('cheque_date', '<=', today()->addDays(30))->count(),
                'bounced' => $cheques()->where('status', 'bounced')->whereDoesntHave('replacement')->count(),
            ],
            'payments' => $payments->map(fn (Payment $payment) => [
                'id' => $payment->id,
                'number' => $payment->payment_number,
                'receivedOn' => $payment->received_on->toDateString(),
                'method' => $payment->method,
                'status' => $payment->status,
                'amount' => (float) $payment->amount,
            ]),
            // Rooms the client rents short-term, without a contract.
            'rentals' => $client->roomRentals()
                ->with(RoomRentalController::listRelations())
                ->withSum(['payments as rent_paid' => fn (Builder $payments) => $payments->where('status', 'cleared')->where('purpose', 'rent')], 'amount')
                ->orderByRaw("case when status = 'active' then 0 else 1 end")
                ->orderByDesc('start_date')
                ->get()
                ->map(fn (RoomRental $rental) => RoomRentalController::listDetails($rental, $rental->rentStanding())),
        ]);
    }

    /**
     * Show the form for editing a client.
     */
    public function edit(Request $request, Client $client): Response
    {
        $this->ensureSameCompany($request, $client);

        return Inertia::render('Clients/Form', [
            'client' => [
                'id' => $client->id,
                ...$client->only([
                    'client_type', 'name', 'contact_person_name', 'email', 'phone', 'trade_license_number', 'tax_registration_number',
                    'id_type', 'id_number', 'nationality', 'address', 'status', 'notes',
                ]),
            ],
            ...$this->formOptions(),
        ]);
    }

    /**
     * Save changes to a client.
     */
    public function update(ClientRequest $request, Client $client): RedirectResponse
    {
        $client->update($request->clientAttributes());

        return to_route('clients.show', $client)->with('success', "{$client->name} was updated.");
    }

    /**
     * @return array<string, list<string>>
     */
    private function formOptions(): array
    {
        return ['types' => Client::TYPES, 'statuses' => Client::STATUSES, 'idTypes' => Client::ID_TYPES];
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return HasMany<Client, Company>
     */
    private function filteredQuery(Company $company, array $filters, ?string $except = null): HasMany
    {
        $search = $filters['search'];

        return $company->clients()
            ->where('client_type', 'company')
            ->when($search !== '', fn (Builder $query) => $query->where(fn (Builder $query) => $query
                ->whereLike('name', "%{$search}%")
                ->orWhereLike('contact_person_name', "%{$search}%")
                ->orWhereLike('email', "%{$search}%")
                ->orWhereLike('phone', "%{$search}%")
                ->orWhereLike('trade_license_number', "%{$search}%")))
            ->when($except !== 'status' && $filters['status'] !== [], fn (Builder $query) => $query->whereIn('status', $filters['status']));
    }

    /**
     * The headline numbers for the companies: how many, how many have an
     * active contract, the people living under their running contracts and
     * rentals (and how many of those are added by name), and what they owe.
     *
     * @return array<string, mixed>
     */
    private function summary(Company $company): array
    {
        $isCompany = fn (Builder $clients) => $clients->where('client_type', 'company');
        $openInvoices = fn () => $company->invoices()->whereHas('client', $isCompany)->whereNot('status', 'void')->whereColumn('amount_paid', '<', 'total');
        $running = $company->contracts()->runningOn()->whereHas('client', $isCompany)->withCount('occupants')->get(['id', 'people_count'])
            ->concat($company->roomRentals()->runningOn()->whereHas('client', $isCompany)->withCount('occupants')->get(['id', 'people_count']));

        return [
            'clients' => $company->clients()->where('client_type', 'company')->count(),
            'withContracts' => $company->clients()->where('client_type', 'company')->whereHas('contracts', fn (Builder $contracts) => $contracts->where('status', 'active'))->count(),
            'activeContracts' => $company->contracts()->where('status', 'active')->whereHas('client', $isCompany)->count(),
            'people' => (int) $running->sum('people_count'),
            'occupants' => (int) $running->sum('occupants_count'),
            'receivable' => round((float) $openInvoices()->sum(DB::raw('total - amount_paid')), 2),
            'overdue' => round((float) $openInvoices()->whereDate('due_date', '<', today())->sum(DB::raw('total - amount_paid')), 2),
        ];
    }
}
