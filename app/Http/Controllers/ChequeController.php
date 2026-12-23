<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\FiltersByPeriod;
use App\Http\Controllers\Concerns\ListsRecords;
use App\Http\Requests\ChequeBulkStatusRequest;
use App\Http\Requests\ChequeDetailsRequest;
use App\Http\Requests\ChequeHandBackRequest;
use App\Http\Requests\ChequeReopenRequest;
use App\Http\Requests\ChequeReplaceRequest;
use App\Http\Requests\ChequeSettleOtherwiseRequest;
use App\Http\Requests\ChequeSettleRequest;
use App\Http\Requests\ChequeStatusChangeRequest;
use App\Models\Cheque;
use App\Models\ChequeStatus;
use App\Models\ChequeUpdate;
use App\Models\Company;
use App\Models\Contract;
use App\Models\HeadLease;
use App\Models\MaintenanceContract;
use App\Models\RoomRental;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * The cheque register: every cheque the company receives from clients and
 * individual tenants or issues to landlords and maintenance contractors,
 * and what happens to each one, moved through the company's cheque
 * statuses one at a time or several together.
 */
class ChequeController extends Controller
{
    use FiltersByPeriod, ListsRecords;

    public const DUE_FILTERS = ['overdue', 'this_week', 'next_30_days'];

    /**
     * List the cheques: those still to deal with first, soonest dated on top.
     * A period narrows them to those dated in it; `party` to the cheques of
     * chosen clients, tenants or landlords (`client:12`, `landlord:3`). The
     * status filter holds the shown statuses (pending, cleared, bounced,
     * cancelled); links from elsewhere can ask for a `stage` instead, which
     * becomes the status it is shown as.
     */
    public function index(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Cheques/Index', ['company' => null]);
        }

        $period = $this->periodFilter($request);
        $filters = [
            ...$this->listFilters($request, [
                'direction' => Cheque::DIRECTIONS,
                'status' => Cheque::SHOWN_STATUSES,
                'due' => self::DUE_FILTERS,
                'purpose' => Cheque::PURPOSES,
                'party' => null,
                'property' => null,
            ]),
            'period' => $period['value'],
        ];
        $filters['property'] = array_values(array_filter($filters['property'], fn (string $property) => ctype_digit($property)));
        $filters['party'] = array_values(array_filter($filters['party'], fn (string $party) => preg_match('/^(client|landlord):\d+$/', $party) === 1));
        $stages = $this->listFilters($request, ['stage' => Cheque::STATUSES])['stage'];

        if ($stages !== []) {
            $filters['status'] = array_values(array_unique([...$filters['status'], ...array_map(fn (string $stage) => Cheque::SHOWN_AS[$stage], $stages)]));
        }

        $dueQuery = fn () => $this->filteredQuery($company, $filters, $period, except: 'due');

        return Inertia::render('Cheques/Index', [
            'company' => ['currency' => $company->default_currency],
            'filters' => $filters,
            'period' => $period,
            'facets' => [
                'status' => $this->statusFacet($this->countBy($this->filteredQuery($company, $filters, $period, except: 'status'), 'status')),
                'due' => array_map(fn (string $due) => ['value' => $due, 'count' => $this->whereDue($dueQuery(), $due)->count()], self::DUE_FILTERS),
                'purpose' => $this->facetOptions(Cheque::PURPOSES, $this->countBy($this->filteredQuery($company, $filters, $period, except: 'purpose'), 'purpose')),
                'party' => $this->partyFacet($company, $filters, $period),
                'property' => $this->propertyFacet($company, $filters, $period),
            ],
            'summary' => self::summary($company),
            'statuses' => self::statusOptions(),
            'banks' => self::knownBanks($company),
            'periodTotals' => $period['kind'] === 'all' ? null : $this->periodTotals($this->filteredQuery($company, $filters, $period)),
            'cheques' => $this->filteredQuery($company, $filters, $period)
                ->with([...self::detailRelations(), ...self::historyRelations()])
                ->orderByRaw("case when status in ('pending', 'received', 'issued', 'deposited') then 0 else 1 end")
                ->orderBy('cheque_date')
                ->orderBy('id')
                ->paginate($filters['perPage'])
                ->withQueryString()
                ->through(fn (Cheque $cheque) => [...self::details($cheque), 'locked' => ! self::mayWorkOn($cheque, $request->user())]),
        ]);
    }

    /**
     * Whether `$user` may move a cheque on, as on a property's payments
     * page: contract cheques with "Work on contract cheques", short-term
     * ones with the short-term bank permission, and landlord or
     * maintenance contract cheques with the edit permission of the
     * payments out cheques (a landlord's for super admins only).
     */
    public static function mayWorkOn(Cheque $cheque, User $user): bool
    {
        return match (true) {
            $cheque->chequeable instanceof Contract => $user->can('property_payments.contract_cheques'),
            $cheque->chequeable instanceof RoomRental => $user->can('property_payments.short_term_bank'),
            $cheque->chequeable instanceof HeadLease => $user->hasFullAccess() && $user->can('out_contract_cheques.edit'),
            $cheque->chequeable instanceof MaintenanceContract => $user->can('out_contract_cheques.edit'),
            default => true,
        };
    }

    /**
     * Record a cheque's details and photos before it goes to the bank.
     */
    public function update(ChequeDetailsRequest $request, Cheque $cheque): RedirectResponse
    {
        $cheque->fill(['notes' => $request->validated('notes')]);
        $cheque->applyEntry($request->entry(), $request->user());

        return back()->with('success', "Cheque {$this->label($cheque)} was saved.");
    }

    /**
     * Move a cheque to another of the company's statuses: one that deposits,
     * clears, bounces, hands back or cancels it, or another name for where
     * it already stands.
     */
    public function changeStatus(ChequeStatusChangeRequest $request, Cheque $cheque): RedirectResponse
    {
        $status = $request->newStatus();

        $cheque->moveTo($status, $request->date('date'), $request->validated('note'), $request->validated('reason'), $request->user());

        $message = match (true) {
            $status->stage === 'cleared' && $cheque->payment !== null => "Cheque {$this->label($cheque)} is now {$status->name} and was recorded as payment {$cheque->payment->payment_number}.",
            $status->stage === 'cleared' && $cheque->rentalPayment !== null => "Cheque {$this->label($cheque)} is now {$status->name} and was recorded as receipt {$cheque->rentalPayment->receipt_number}.",
            $status->stage === 'bounced' => "Cheque {$this->label($cheque)} is now {$status->name}. Record the replacement cheque when it arrives.",
            default => "Cheque {$this->label($cheque)} is now {$status->name}.",
        };

        return back()->with('success', $message);
    }

    /**
     * Approve a cheque in one step: its money moved, recorded as the
     * client's payment or the tenant's receipt when it was received.
     */
    public function settle(ChequeSettleRequest $request, Cheque $cheque): RedirectResponse
    {
        $cheque->settle($request->date('date'), $request->validated('note'), $request->user());

        $message = match (true) {
            $cheque->payment !== null => "Cheque {$this->label($cheque)} was approved and recorded as payment {$cheque->payment->payment_number}.",
            $cheque->rentalPayment !== null => "Cheque {$this->label($cheque)} was approved and recorded as receipt {$cheque->rentalPayment->receipt_number}.",
            default => "Cheque {$this->label($cheque)} was approved.",
        };

        return back()->with('success', $message);
    }

    /**
     * Settle a client contract cheque by cash or bank transfer instead: the
     * payment is recorded on the contract and the cheque kept in the office
     * or handed back.
     */
    public function settleOtherwise(ChequeSettleOtherwiseRequest $request, Cheque $cheque): RedirectResponse
    {
        $cheque->settleOtherwise(
            $request->validated('method'),
            $request->date('date'),
            $request->validated('custody'),
            $request->file('proof'),
            $request->validated('note'),
            $request->user(),
        );

        $how = $request->validated('method') === 'cash' ? 'cash' : 'bank transfer';
        $payment = $cheque->payment()->value('payment_number');

        return back()->with('success', "Cheque {$this->label($cheque)} was settled by {$how} and recorded as payment {$payment}.");
    }

    /**
     * Hand a settled cheque kept in the office back to the client.
     */
    public function handBack(ChequeHandBackRequest $request, Cheque $cheque): RedirectResponse
    {
        $cheque->handBackToClient($request->date('date'), $request->validated('note'), $request->user());

        return back()->with('success', "Cheque {$this->label($cheque)} was handed back to the client.");
    }

    /**
     * The proof of a cheque settled by cash or transfer, for the company's own users only.
     */
    public function settlementProof(Request $request, Cheque $cheque): StreamedResponse
    {
        $this->ensureSameCompany($request, $cheque);

        $path = $cheque->settlement_proof_path;

        abort_unless($path && Storage::disk(Cheque::IMAGE_DISK)->exists($path), 404);

        return Storage::disk(Cheque::IMAGE_DISK)->response($path, $cheque->settlement_proof_name, ['Cache-Control' => 'private, max-age=3600']);
    }

    /**
     * Take a cheque approved or bounced by mistake back to pending,
     * undoing the payment made from it. For super admins only.
     */
    public function reopen(ChequeReopenRequest $request, Cheque $cheque): RedirectResponse
    {
        $cheque->reopen($request->date('date'), $request->validated('note'), $request->user());

        return back()->with('success', "Cheque {$this->label($cheque)} is pending again.");
    }

    /**
     * Move the cheques chosen on the register to one status together.
     * Cheques that cannot take that move now are left as they are.
     *
     * @throws ValidationException When none of the chosen cheques can move.
     */
    public function bulkStatus(ChequeBulkStatusRequest $request): RedirectResponse
    {
        $status = $request->newStatus();
        $moved = 0;
        $left = 0;

        foreach ($request->cheques() as $cheque) {
            // Putting a cheque back a step is done one cheque at a time.
            if ($cheque->stepsBackTo($status)) {
                $left++;

                continue;
            }

            try {
                $cheque->moveTo($status, $request->date('date'), $request->validated('note'), $request->validated('reason'), $request->user());
                $moved++;
            } catch (ValidationException) {
                $left++;
            }
        }

        if ($moved === 0) {
            throw ValidationException::withMessages(['cheque_status_id' => "None of the chosen cheques can move to {$status->name} right now."]);
        }

        $message = "{$moved} ".Str::plural('cheque', $moved)." moved to {$status->name}.";

        if ($left > 0) {
            $message .= " {$left} could not move to it yet and ".($left === 1 ? 'was' : 'were').' left as '.($left === 1 ? 'it was.' : 'they were.');
        }

        return back()->with('success', $message);
    }

    /**
     * Record the new cheque standing in for a bounced one.
     */
    public function replace(ChequeReplaceRequest $request, Cheque $cheque): RedirectResponse
    {
        $replacement = $cheque->replaceWith($request->entry(), $request->user());

        return back()->with('success', "Replacement cheque {$this->label($replacement)} was recorded for the bounced cheque {$this->label($cheque)}.");
    }

    /**
     * Open the invoice a client contract's rent cheque pays, raising the
     * invoice for its period first when the contract is not invoiced that
     * far yet.
     */
    public function invoice(Request $request, Cheque $cheque): RedirectResponse
    {
        $this->ensureSameCompany($request, $cheque);

        abort_unless($cheque->hasContractInvoice(), 404);

        $invoice = $cheque->contractInvoice();

        if ($invoice === null) {
            return back()->withErrors(['invoice' => 'This cheque has no invoice yet, and its contract is no longer active, so none can be raised.']);
        }

        return to_route('invoices.show', $invoice);
    }

    /**
     * A photo of one side of a cheque, for the company's own users only.
     */
    public function image(Request $request, Cheque $cheque, string $side): StreamedResponse
    {
        $this->ensureSameCompany($request, $cheque);

        $path = $cheque->{"{$side}_image_path"};

        abort_unless($path && Storage::disk(Cheque::IMAGE_DISK)->exists($path), 404);

        if ($request->boolean('download')) {
            return Storage::disk(Cheque::IMAGE_DISK)->download($path, $cheque->photoFileName()."-{$side}.".(pathinfo($path, PATHINFO_EXTENSION) ?: 'jpg'));
        }

        return Storage::disk(Cheque::IMAGE_DISK)->response($path, null, ['Cache-Control' => 'private, max-age=3600']);
    }

    /**
     * Both photos of a cheque on one page of a PDF, as a download.
     */
    public function imagesPdf(Request $request, Cheque $cheque): HttpResponse
    {
        $this->ensureSameCompany($request, $cheque);

        $pdf = $cheque->photosPdf();

        abort_if($pdf === null, 404);

        return response($pdf, 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.$cheque->photoFileName().'.pdf"',
        ]);
    }

    /**
     * Build the cheque schedule of a contract that has none yet.
     */
    public function scheduleContract(Request $request, Contract $contract): RedirectResponse
    {
        $this->ensureSameCompany($request, $contract);

        if (! $contract->isEditable()) {
            throw ValidationException::withMessages(['action' => 'An ended or terminated contract can no longer change its cheques.']);
        }

        $contract->syncCheques([], $request->user());

        return back()->with('success', "The cheque schedule of {$contract->contract_number} was set up. Record each cheque as you receive it.");
    }

    /**
     * Build the cheque schedule of a head lease that has none yet.
     */
    public function scheduleLease(Request $request, HeadLease $headLease): RedirectResponse
    {
        $this->ensureSameCompany($request, $headLease);

        $headLease->syncCheques([], $request->user());

        return back()->with('success', "The cheque schedule of {$headLease->lease_number} was set up. Record each cheque as you write it.");
    }

    /**
     * Build the cheque schedule of a maintenance contract that has none yet,
     * such as one added before its cheques were tracked.
     */
    public function scheduleMaintenanceContract(Request $request, MaintenanceContract $maintenanceContract): RedirectResponse
    {
        $this->ensureSameCompany($request, $maintenanceContract);

        $maintenanceContract->syncCheques([], $request->user());

        return back()->with('success', "The cheque schedule of {$maintenanceContract->contract_number} was set up. Record each cheque as you write it.");
    }

    /**
     * The relations details() reads, for eager loading.
     *
     * @return array<string, mixed>
     */
    public static function detailRelations(): array
    {
        return [
            'chequeable' => fn (MorphTo $morph) => $morph->morphWith([
                Contract::class => ['client:id,name'],
                HeadLease::class => ['landlord:id,name', 'property:id,name,code'],
                MaintenanceContract::class => ['property:id,name,code'],
                RoomRental::class => ['client:id,name', 'property:id,name,code'],
            ]),
            'chequeStatus:id,name,slug,color,stage',
            'replacement:id,replaces_id',
            'payment:id,cheque_id,payment_number',
            'rentalPayment:id,cheque_id,receipt_number,status',
        ];
    }

    /**
     * An agreement's cheques with what the cheque pages need to show and
     * update them, the deposit first and then in schedule order.
     *
     * @param  MorphMany<Cheque, Contract|HeadLease>  $cheques
     * @return MorphMany<Cheque, Contract|HeadLease>
     */
    public static function scheduleOrder(MorphMany $cheques): MorphMany
    {
        return $cheques
            ->with([
                'chequeStatus:id,name,slug,color,stage',
                'replacement:id,replaces_id',
                'payment:id,cheque_id,payment_number',
                'rentalPayment:id,cheque_id,receipt_number,status',
                ...self::historyRelations(),
            ])
            ->orderByRaw("case when purpose = 'security_deposit' then 0 else 1 end")
            ->orderBy('sequence')
            ->orderBy('id');
    }

    /**
     * The relations a cheque's history needs, for the pages where cheques are updated.
     *
     * @return array<string, mixed>
     */
    public static function historyRelations(): array
    {
        return [
            'updates' => fn (HasMany $updates) => $updates
                ->with(['status:id,name,slug,color,stage', 'previousStatus:id,name,slug,color,stage', 'user:id,name'])
                ->latest('changed_on')
                ->latest('id'),
        ];
    }

    /**
     * The cheque statuses offered when updating cheques, in order, with the
     * stage each means and which cheques (received, issued) it applies to.
     * Only those shown: pending, approved, bounced and cancelled.
     *
     * @return list<array<string, mixed>>
     */
    public static function statusOptions(): array
    {
        return ChequeStatus::query()
            ->where('is_active', true)
            ->whereIn('stage', Cheque::SHOWN_STATUSES)
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get()
            ->map(fn (ChequeStatus $status) => [...$status->only(['id', 'name', 'slug', 'description', 'stage', 'color']), 'directions' => $status->directions()])
            ->all();
    }

    /**
     * One cheque as the pages show it, with who it is from or to and what can happen to it next.
     *
     * @return array<string, mixed>
     */
    public static function details(Cheque $cheque): array
    {
        $agreement = $cheque->chequeable;
        $version = $cheque->updated_at?->timestamp;

        $receipt = match (true) {
            $cheque->payment !== null => ['id' => $cheque->payment->id, 'payment_number' => $cheque->payment->payment_number, 'url' => route('payments.show', $cheque->payment->id)],
            $cheque->rentalPayment !== null => ['id' => $cheque->rentalPayment->id, 'payment_number' => $cheque->rentalPayment->receipt_number, 'url' => route('rental-payments.show', $cheque->rentalPayment->id)],
            default => null,
        };

        return [
            'id' => $cheque->id,
            'direction' => $cheque->direction,
            'purpose' => $cheque->purpose,
            'sequence' => $cheque->sequence,
            'periodStart' => $cheque->period_start?->toDateString(),
            'periodEnd' => $cheque->period_end?->toDateString(),
            'chequeDate' => $cheque->cheque_date->toDateString(),
            'amount' => (float) $cheque->amount,
            'chequeNumber' => $cheque->cheque_number,
            'bankName' => $cheque->bank_name,
            'accountHolder' => $cheque->account_holder,
            'status' => $cheque->status,
            'chequeStatus' => $cheque->chequeStatus?->only(['id', 'name', 'slug', 'color', 'stage']),
            'isOverdue' => $cheque->isOverdue(),
            'isDueNow' => $cheque->isDueNow(),
            'handedOverOn' => $cheque->handed_over_on?->toDateString(),
            'depositedOn' => $cheque->deposited_on?->toDateString(),
            'clearedOn' => $cheque->cleared_on?->toDateString(),
            'bouncedOn' => $cheque->bounced_on?->toDateString(),
            'bounceReason' => $cheque->bounce_reason,
            'notes' => $cheque->notes,
            'frontImageUrl' => $cheque->front_image_path ? route('cheques.image', [$cheque, 'front', 'v' => $version]) : null,
            'backImageUrl' => $cheque->back_image_path ? route('cheques.image', [$cheque, 'back', 'v' => $version]) : null,
            'actions' => $cheque->allowedActions(),
            'backTo' => $cheque->stagesBack(),
            'canEdit' => $cheque->isEditable(),
            'canReplace' => $cheque->status === 'bounced' && $cheque->replacement === null,
            'canSettle' => $cheque->canBeSettled(),
            'canSettleOtherwise' => $cheque->canBeSettledOtherwise(),
            'settlement' => $cheque->isSettledOtherwise() ? [
                'by' => $cheque->settled_by,
                'on' => $cheque->settled_on?->toDateString(),
                'custody' => $cheque->custody,
                'returnedOn' => $cheque->returned_to_client_on?->toDateString(),
                'proofUrl' => $cheque->settlement_proof_path ? route('cheques.settlement-proof', [$cheque, 'v' => $version]) : null,
            ] : null,
            // Only a super admin takes a cheque back to pending.
            'canReopen' => $cheque->canBeReopened() && Gate::allows('put-cheques-straight'),
            'replacesId' => $cheque->replaces_id,
            'replacementId' => $cheque->replacement?->id,
            'payment' => $receipt,
            'invoiceUrl' => $cheque->hasContractInvoice() ? route('cheques.invoice', $cheque) : null,
            'agreement' => match (true) {
                $agreement instanceof Contract => ['type' => 'contract', 'id' => $agreement->id, 'number' => $agreement->contract_number],
                $agreement instanceof HeadLease => ['type' => 'head_lease', 'id' => $agreement->id, 'number' => $agreement->lease_number],
                $agreement instanceof RoomRental => ['type' => 'room_rental', 'id' => $agreement->id, 'number' => $agreement->rental_number],
                $agreement instanceof MaintenanceContract => ['type' => 'maintenance_contract', 'id' => $agreement->id, 'number' => $agreement->contract_number, 'service' => $agreement->service],
                default => null,
            },
            // A contractor is known by name only, so their cheques open the contract.
            'party' => match (true) {
                $agreement instanceof Contract, $agreement instanceof RoomRental => ['type' => 'client', 'id' => $agreement->client_id, 'name' => $agreement->client?->name],
                $agreement instanceof HeadLease => ['type' => 'landlord', 'id' => $agreement->landlord_id, 'name' => $agreement->landlord?->name],
                $agreement instanceof MaintenanceContract => ['type' => 'vendor', 'id' => null, 'name' => $agreement->vendor_name],
                default => null,
            },
            'property' => $agreement instanceof HeadLease || $agreement instanceof RoomRental || $agreement instanceof MaintenanceContract
                ? $agreement->property?->only(['id', 'name', 'code'])
                : null,
            'history' => $cheque->relationLoaded('updates') ? $cheque->updates->map(fn (ChequeUpdate $update) => [
                'id' => $update->id,
                'status' => $update->status?->only(['id', 'name', 'slug', 'color', 'stage']),
                'previous' => $update->previousStatus?->only(['id', 'name', 'slug', 'color', 'stage']),
                'changedOn' => $update->changed_on->toDateString(),
                'note' => $update->note,
                'by' => $update->user?->name,
            ])->all() : null,
        ];
    }

    /**
     * A stored cheque as the lease and contract forms prefill it.
     *
     * @return array<string, mixed>
     */
    public static function formDetails(Cheque $cheque): array
    {
        return [
            'id' => $cheque->id,
            'key' => $cheque->scheduleKey(),
            'purpose' => $cheque->purpose,
            'sequence' => $cheque->sequence,
            'period_start' => $cheque->period_start?->toDateString(),
            'period_end' => $cheque->period_end?->toDateString(),
            'status' => $cheque->status,
            'cheque_status' => $cheque->chequeStatus?->only(['id', 'name', 'slug', 'color', 'stage']),
            'locked' => ! $cheque->isEditable(),
            'cheque_date' => $cheque->cheque_date->toDateString(),
            'amount' => (float) $cheque->amount,
            'cheque_number' => $cheque->cheque_number,
            'bank_name' => $cheque->bank_name,
            'account_holder' => $cheque->account_holder,
            'front_image_url' => $cheque->front_image_path ? route('cheques.image', [$cheque, 'front', 'v' => $cheque->updated_at?->timestamp]) : null,
            'back_image_url' => $cheque->back_image_path ? route('cheques.image', [$cheque, 'back', 'v' => $cheque->updated_at?->timestamp]) : null,
        ];
    }

    /**
     * Banks the company's cheques have been drawn on, offered as suggestions.
     *
     * @return list<string>
     */
    public static function knownBanks(Company $company): array
    {
        return $company->cheques()->whereNotNull('bank_name')->distinct()->orderBy('bank_name')->limit(50)->pluck('bank_name')->all();
    }

    /**
     * Headline figures across every cheque: what is pending from clients
     * (and of that, overdue or due in the next 30 days), what goes out
     * soon, what bounced and what was approved this month.
     *
     * @return array<string, array{count: int, amount: float}>
     */
    public static function summary(Company $company): array
    {
        $totals = fn (Builder|HasMany $query) => ['count' => (clone $query)->count(), 'amount' => round((float) (clone $query)->sum('amount'), 2)];
        $today = today();

        return [
            'pending' => $totals($company->cheques()->where('direction', 'received')->open()),
            'overdue' => $totals($company->cheques()->where('direction', 'received')->open()->whereDate('cheque_date', '<', $today)),
            'upcoming' => $totals($company->cheques()->where('direction', 'received')->open()->whereBetween('cheque_date', [$today, $today->copy()->addDays(30)])),
            'dueToPay' => $totals($company->cheques()->where('direction', 'issued')->open()->whereDate('cheque_date', '<=', $today->copy()->addDays(30))),
            'bounced' => $totals($company->cheques()->where('status', 'bounced')->whereDoesntHave('replacement')),
            'clearedThisMonth' => $totals($company->cheques()->where('direction', 'received')->where('status', 'cleared')->whereBetween('cleared_on', [$today->copy()->startOfMonth(), $today])),
        ];
    }

    /**
     * The shown statuses (pending, collected, approved, bounced, cancelled) as filter
     * options, with how many listed cheques are in each.
     *
     * @param  Collection<array-key, int>  $counts  by stage
     * @return list<array{value: string, count: int}>
     */
    private function statusFacet(Collection $counts): array
    {
        return array_map(fn (string $shown) => [
            'value' => $shown,
            'count' => (int) $counts->only(Cheque::stagesShownAs([$shown]))->sum(),
        ], Cheque::SHOWN_STATUSES);
    }

    /**
     * Who the listed cheques are from or to, as filter options with how many
     * cheques each has: clients and tenants first, then landlords.
     * Contractors are not listed; search finds their cheques by name. A
     * chosen party stays listed even at zero so its filter chip keeps its name.
     *
     * @param  array<string, mixed>  $filters
     * @param  array{from: ?string, to: ?string}  $period
     * @return list<array{value: string, label: string, count: int}>
     */
    private function partyFacet(Company $company, array $filters, array $period): array
    {
        $cheques = $this->filteredQuery($company, $filters, $period, except: 'party')
            ->with(['chequeable' => fn (MorphTo $morph) => $morph->morphWith([
                Contract::class => ['client:id,name'],
                HeadLease::class => ['landlord:id,name'],
                RoomRental::class => ['client:id,name'],
            ])])
            ->get(['id', 'chequeable_type', 'chequeable_id']);

        $options = $cheques
            ->map(fn (Cheque $cheque) => match (true) {
                $cheque->chequeable instanceof HeadLease => ['value' => "landlord:{$cheque->chequeable->landlord_id}", 'label' => $cheque->chequeable->landlord?->name, 'type' => 1],
                $cheque->chequeable instanceof Contract, $cheque->chequeable instanceof RoomRental => ['value' => "client:{$cheque->chequeable->client_id}", 'label' => $cheque->chequeable->client?->name, 'type' => 0],
                default => null,
            })
            ->filter()
            ->groupBy('value')
            ->map(fn ($group, string $value) => ['value' => $value, 'label' => $group->first()['label'] ?? $value, 'count' => $group->count(), 'type' => $group->first()['type']]);

        foreach ($filters['party'] as $chosen) {
            if (! $options->has($chosen)) {
                [$type, $id] = explode(':', $chosen);
                $name = $type === 'client' ? $company->clients()->whereKey($id)->value('name') : $company->landlords()->whereKey($id)->value('name');

                if ($name !== null) {
                    $options->put($chosen, ['value' => $chosen, 'label' => $name, 'count' => 0, 'type' => $type === 'client' ? 0 : 1]);
                }
            }
        }

        return $options
            ->sortBy(fn (array $option) => [$option['type'], mb_strtolower((string) $option['label'])])
            ->map(fn (array $option) => ['value' => $option['value'], 'label' => (string) $option['label'], 'count' => $option['count']])
            ->values()
            ->all();
    }

    /**
     * The properties the cheques listed are for, with how many each, so
     * the register can be narrowed to one or more of them. A contract
     * renting in several properties counts at each of them.
     *
     * @param  array<string, mixed>  $filters
     * @param  array<string, mixed>  $period
     * @return list<array{value: string, label: string, count: int}>
     */
    private function propertyFacet(Company $company, array $filters, array $period): array
    {
        $counts = $this->filteredQuery($company, $filters, $period, except: 'property')
            ->with(['chequeable' => fn (MorphTo $morph) => $morph->morphWith([Contract::class => ['lines:id,contract_id,property_id']])])
            ->get(['id', 'chequeable_type', 'chequeable_id'])
            ->flatMap(fn (Cheque $cheque) => $cheque->chequeable instanceof Contract
                ? $cheque->chequeable->lines->pluck('property_id')->unique()->all()
                : [$cheque->chequeable?->property_id])
            ->filter()
            ->countBy();

        return $company->properties()
            ->orderBy('name')
            ->get(['id', 'name'])
            ->filter(fn ($property) => $counts->has($property->id) || in_array((string) $property->id, $filters['property'], true))
            ->map(fn ($property) => ['value' => (string) $property->id, 'label' => $property->name, 'count' => (int) $counts->get($property->id, 0)])
            ->values()
            ->all();
    }

    /**
     * Money in and out on the cheques listed for a period, by direction.
     *
     * @param  HasMany<Cheque, Company>  $query
     * @return array<string, array{count: int, amount: float, cleared: float}>
     */
    private function periodTotals(HasMany $query): array
    {
        $rows = $query->toBase()
            ->whereNotIn('status', ['cancelled', 'returned'])
            ->groupBy('direction')
            ->selectRaw("direction, count(*) as aggregate, sum(amount) as total, sum(case when status = 'cleared' then amount else 0 end) as cleared")
            ->get()
            ->keyBy('direction');

        return collect(Cheque::DIRECTIONS)
            ->mapWithKeys(fn (string $direction) => [$direction => [
                'count' => (int) ($rows[$direction]->aggregate ?? 0),
                'amount' => round((float) ($rows[$direction]->total ?? 0), 2),
                'cleared' => round((float) ($rows[$direction]->cleared ?? 0), 2),
            ]])
            ->all();
    }

    /**
     * @param  array<string, mixed>  $filters
     * @param  array{from: ?string, to: ?string}  $period
     * @return HasMany<Cheque, Company>
     */
    private function filteredQuery(Company $company, array $filters, array $period, ?string $except = null): HasMany
    {
        $search = $filters['search'];
        $parties = collect($filters['party'])->map(fn (string $party) => explode(':', $party))->groupBy(0)->map(fn ($group) => $group->pluck(1)->map(fn ($id) => (int) $id)->all());

        return $this->wherePeriod($company->cheques(), 'cheque_date', $period)
            // Landlords' head lease cheques are for super admins only, as on a property's payments page.
            ->when(! request()->user()?->hasFullAccess(), fn (Builder $query) => $query->whereNot('chequeable_type', (new HeadLease)->getMorphClass()))
            ->when($search !== '', fn (Builder $query) => $query->where(fn (Builder $query) => $query
                ->whereLike('cheque_number', "%{$search}%")
                ->orWhereLike('bank_name', "%{$search}%")
                ->orWhereLike('account_holder', "%{$search}%")
                ->orWhereHasMorph('chequeable', [Contract::class], fn (Builder $contracts) => $contracts
                    ->whereLike('contract_number', "%{$search}%")
                    ->orWhereHas('client', fn (Builder $clients) => $clients->whereLike('name', "%{$search}%")))
                ->orWhereHasMorph('chequeable', [HeadLease::class], fn (Builder $leases) => $leases
                    ->whereLike('lease_number', "%{$search}%")
                    ->orWhereHas('landlord', fn (Builder $landlords) => $landlords->whereLike('name', "%{$search}%"))
                    ->orWhereHas('property', fn (Builder $properties) => $properties->whereLike('name', "%{$search}%")))
                ->orWhereHasMorph('chequeable', [RoomRental::class], fn (Builder $rentals) => $rentals
                    ->whereLike('rental_number', "%{$search}%")
                    ->orWhereHas('client', fn (Builder $clients) => $clients->whereLike('name', "%{$search}%")))
                ->orWhereHasMorph('chequeable', [MaintenanceContract::class], fn (Builder $contracts) => $contracts
                    ->whereLike('contract_number', "%{$search}%")
                    ->orWhereLike('vendor_name', "%{$search}%")
                    ->orWhereHas('property', fn (Builder $properties) => $properties->whereLike('name', "%{$search}%")))))
            ->when($except !== 'party' && $parties->isNotEmpty(), fn (Builder $query) => $query->where(function (Builder $query) use ($parties) {
                if ($parties->has('client')) {
                    $query->orWhereHasMorph('chequeable', [Contract::class, RoomRental::class], fn (Builder $agreements) => $agreements->whereIn('client_id', $parties['client']));
                }

                if ($parties->has('landlord')) {
                    $query->orWhereHasMorph('chequeable', [HeadLease::class], fn (Builder $leases) => $leases->whereIn('landlord_id', $parties['landlord']));
                }
            }))
            ->when($except !== 'property' && $filters['property'] !== [], fn (Builder $query) => $query->where(fn (Builder $query) => $query
                ->whereHasMorph('chequeable', [HeadLease::class, MaintenanceContract::class, RoomRental::class], fn (Builder $agreements) => $agreements->whereIn('property_id', $filters['property']))
                ->orWhereHasMorph('chequeable', [Contract::class], fn (Builder $contracts) => $contracts->whereHas('lines', fn (Builder $lines) => $lines->whereIn('property_id', $filters['property'])))))
            ->when($filters['direction'] !== [], fn (Builder $query) => $query->whereIn('direction', $filters['direction']))
            ->when($except !== 'status' && $filters['status'] !== [], fn (Builder $query) => $query->whereIn('status', Cheque::stagesShownAs($filters['status'])))
            ->when($except !== 'purpose' && $filters['purpose'] !== [], fn (Builder $query) => $query->whereIn('purpose', $filters['purpose']))
            ->when($except !== 'due' && $filters['due'] !== [], fn (Builder $query) => $query->where(function (Builder $query) use ($filters) {
                foreach ($filters['due'] as $due) {
                    $query->orWhere(fn (Builder $query) => $this->whereDue($query, $due));
                }
            }));
    }

    /**
     * @template TQuery of Builder|HasMany
     *
     * @param  TQuery  $query
     * @return TQuery
     */
    private function whereDue(Builder|HasMany $query, string $due): Builder|HasMany
    {
        $today = today();

        return match ($due) {
            'overdue' => $query->open()->whereDate('cheque_date', '<', $today),
            'this_week' => $query->open()->whereBetween('cheque_date', [$today, $today->copy()->addDays(7)]),
            default => $query->open()->whereBetween('cheque_date', [$today, $today->copy()->addDays(30)]),
        };
    }

    /**
     * The cheque's number, or its place in the schedule before it has one.
     */
    private function label(Cheque $cheque): string
    {
        return $cheque->cheque_number ?? "{$cheque->sequence}";
    }
}
