<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\ListsRecords;
use App\Http\Requests\QuotationRequest;
use App\Models\AssistantDraft;
use App\Models\Client;
use App\Models\Company;
use App\Models\Landlord;
use App\Models\Quotation;
use App\Models\QuotationSend;
use App\Models\QuotationType;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * A company's quotations: the list of drafts and sent ones, the history of
 * everything sent, and writing a quotation from a type's template in the
 * editor. Sending is QuotationSendController's.
 */
class QuotationController extends Controller
{
    use ListsRecords;

    /**
     * List the company's quotations, newest change first.
     */
    public function index(Request $request): Response
    {
        $company = $this->currentCompany($request);
        $filters = $this->listFilters($request, ['status' => Quotation::STATUSES, 'types' => null]);
        $typeCounts = $this->countBy($this->filteredQuery($company, $filters, except: 'types'), 'quotation_type_id');

        return Inertia::render('Quotations/Index', [
            'filters' => $filters,
            'facets' => [
                'status' => $this->facetOptions(Quotation::STATUSES, $this->countBy($this->filteredQuery($company, $filters, except: 'status'), 'status')),
                'types' => QuotationType::withTrashed()
                    ->whereBelongsTo($company)
                    ->whereKey($typeCounts->keys())
                    ->orderBy('name')
                    ->get(['id', 'name'])
                    ->map(fn (QuotationType $type) => ['value' => (string) $type->id, 'label' => $type->name, 'count' => $typeCounts->get($type->id, 0)]),
            ],
            'summary' => $this->summary($company),
            'hasTypes' => $company->quotationTypes()->exists(),
            'quotations' => $this->filteredQuery($company, $filters)
                ->with(['type:id,name', 'creator:id,name'])
                ->withCount('sends')
                ->withSum('sends as opens', 'open_count')
                ->orderByDesc('updated_at')
                ->orderByDesc('id')
                ->paginate($filters['perPage'])
                ->withQueryString()
                ->through(fn (Quotation $quotation) => [
                    ...self::summaryOf($quotation),
                    'sendCount' => $quotation->sends_count,
                    'opens' => (int) $quotation->opens,
                ]),
        ]);
    }

    /**
     * Everything the company has sent, latest first: which quotation, to
     * whom, how, by which user, and the PDF as it went out.
     */
    public function history(Request $request): Response
    {
        $company = $this->currentCompany($request);
        $filters = $this->listFilters($request, ['kinds' => Quotation::RECIPIENT_KINDS]);
        $search = $filters['search'];
        $sends = fn (?string $except = null): HasMany => $company->quotationSends()
            ->when($search !== '', fn (Builder $query) => $query->where(fn (Builder $query) => $query
                ->whereLike('name', "%{$search}%")
                ->orWhereLike('recipient_name', "%{$search}%")
                ->orWhereLike('recipient_phone', "%{$search}%")
                ->orWhereLike('recipient_email', "%{$search}%")
                ->orWhereHas('quotation', fn (Builder $quotation) => $quotation->whereLike('quotation_number', "%{$search}%"))))
            ->when($except !== 'kinds' && $filters['kinds'] !== [], fn (Builder $query) => $query->whereIn('recipient_kind', $filters['kinds']));

        return Inertia::render('Quotations/History', [
            'filters' => $filters,
            'facets' => ['kinds' => $this->facetOptions(Quotation::RECIPIENT_KINDS, $this->countBy($sends('kinds'), 'recipient_kind'))],
            'summary' => $this->summary($company),
            'sends' => $sends()
                ->with(['quotation:id,quotation_number', 'sender:id,name'])
                ->orderByDesc('id')
                ->paginate($filters['perPage'])
                ->withQueryString()
                ->through(fn (QuotationSend $send) => QuotationSendController::details($send)),
        ]);
    }

    /**
     * Start a new quotation: choose its type, then write it from that type's
     * template, with what ECScout prepared written in when it comes from there.
     */
    public function create(Request $request): Response
    {
        $company = $this->currentCompany($request);
        $type = $request->filled('type') ? $company->quotationTypes()->find($request->integer('type')) : null;

        if ($type === null) {
            return Inertia::render('Quotations/Create', ['types' => QuotationTypeController::cards($company)]);
        }

        return $this->editor($company, $request->user(), $type, null, AssistantDraft::formFor($request, 'quotation'));
    }

    /**
     * Save a new quotation as a draft and open it in the editor, ready to send when asked.
     */
    public function store(QuotationRequest $request): RedirectResponse
    {
        $company = $this->currentCompany($request);

        $quotation = DB::transaction(function () use ($request, $company): Quotation {
            $quotation = $company->quotations()->make($request->quotationDetails());
            $quotation->forceFill([
                'quotation_type_id' => $request->validated('quotation_type_id'),
                'quotation_number' => Quotation::nextNumber($company->id),
                'created_by' => $request->user()->id,
            ])->save();

            return $quotation;
        });

        return $this->backToEditor($request, $quotation, "Draft {$quotation->quotation_number} was saved.");
    }

    /**
     * One quotation: who it is for, every time it was sent, and the page
     * as it went out (the one asked for with `snapshot`, else the latest),
     * or as it stands for a draft. `sent` names the send just made, so the
     * page offers to open WhatsApp for it.
     */
    public function show(Request $request, Quotation $quotation): Response
    {
        $this->ensureSameCompany($request, $quotation);

        $sends = $quotation->sends()->with('sender:id,name')->get();
        $shown = $sends->firstWhere('id', $request->integer('snapshot')) ?? $sends->first();

        return Inertia::render('Quotations/Show', [
            'quotation' => [
                ...self::summaryOf($quotation->load(['type:id,name', 'creator:id,name'])),
                'recipientPhone' => $quotation->recipient_phone,
                'recipientEmail' => $quotation->recipient_email,
                'createdAt' => $quotation->created_at?->toIso8601String(),
                // Edited since it last went out: what the customer holds is older than the quotation.
                'hasUnsentChanges' => $sends->isNotEmpty() && $sends->first()->snapshot_html !== $quotation->content_html,
            ],
            'sends' => $sends->map(fn (QuotationSend $send) => QuotationSendController::details($send->setRelation('quotation', $quotation))),
            'preview' => ['sendId' => $shown?->id, 'html' => $shown ? $shown->snapshot_html : $quotation->content_html],
            'justSent' => $sends->firstWhere('id', $request->integer('sent'))?->id,
        ]);
    }

    /**
     * Open a quotation in the editor, to change it, save it or send it.
     */
    public function edit(Request $request, Quotation $quotation): Response
    {
        $this->ensureSameCompany($request, $quotation);

        return $this->editor($this->currentCompany($request), $request->user(), $quotation->type, $quotation);
    }

    /**
     * Save changes to a quotation. What was already sent stays as it went out.
     */
    public function update(QuotationRequest $request, Quotation $quotation): RedirectResponse
    {
        $quotation->update($request->quotationDetails());

        return $this->backToEditor($request, $quotation, "{$quotation->quotation_number} was saved.");
    }

    /**
     * Write a new draft that starts as a copy of a quotation, for another customer or a new offer.
     */
    public function duplicate(Request $request, Quotation $quotation): RedirectResponse
    {
        $this->ensureSameCompany($request, $quotation);

        $copy = DB::transaction(function () use ($request, $quotation): Quotation {
            $copy = $quotation->replicate(['status', 'last_sent_at']);
            $copy->forceFill([
                'name' => Str::limit("Copy of {$quotation->name}", 157),
                'quotation_number' => Quotation::nextNumber($quotation->company_id),
                'created_by' => $request->user()->id,
            ])->save();

            return $copy;
        });

        return to_route('quotations.edit', $copy)->with('success', "{$copy->quotation_number} is a copy of {$quotation->quotation_number}. Change it and send it.");
    }

    /**
     * Delete a draft. A quotation that was sent stays, with its history.
     *
     * @throws ValidationException When the quotation was sent.
     */
    public function destroy(Request $request, Quotation $quotation): RedirectResponse
    {
        $this->ensureSameCompany($request, $quotation);

        if ($quotation->wasSent()) {
            throw ValidationException::withMessages([
                'quotation' => "{$quotation->quotation_number} was sent, so it stays in the history and cannot be deleted.",
            ]);
        }

        $quotation->delete();

        return to_route('quotations.index')->with('success', "Draft {$quotation->quotation_number} was deleted.");
    }

    /**
     * Keep a picture put into a quotation or a template, and answer with
     * the link the page shows it from.
     */
    public function storeImage(Request $request): JsonResponse
    {
        $company = $this->currentCompany($request);
        $request->validate(
            ['image' => ['required', 'image', 'mimes:jpg,jpeg,png,webp,gif', 'max:8192']],
            ['image.*' => 'Choose a picture (JPG, PNG, WebP or GIF) of up to 8 MB.'],
        );

        $path = $request->file('image')->store(QuotationSend::FOLDER."/{$company->id}/images", QuotationSend::DISK);

        return response()->json(['url' => route('quotations.images.show', basename($path), false)]);
    }

    /**
     * A picture used in the company's quotations, for its own users only.
     */
    public function image(Request $request, string $name): StreamedResponse
    {
        $disk = Storage::disk(QuotationSend::DISK);
        $path = QuotationSend::FOLDER."/{$request->user()->company_id}/images/{$name}";

        abort_unless($request->user()->company_id !== null && $disk->exists($path), 404);

        return $disk->response($path, null, ['Cache-Control' => 'private, max-age=604800', 'X-Content-Type-Options' => 'nosniff']);
    }

    /**
     * A quotation as the lists and its own page show it.
     *
     * @return array<string, mixed>
     */
    public static function summaryOf(Quotation $quotation): array
    {
        return [
            'id' => $quotation->id,
            'number' => $quotation->quotation_number,
            'name' => $quotation->name,
            'status' => $quotation->status,
            'type' => $quotation->type?->name,
            'recipientKind' => $quotation->recipient_kind,
            'recipientName' => $quotation->recipient_name,
            'createdBy' => $quotation->creator?->name,
            'lastSentAt' => $quotation->last_sent_at?->toIso8601String(),
            'updatedAt' => $quotation->updated_at?->toIso8601String(),
        ];
    }

    /**
     * The company's quotations matching the list's search and filters,
     * leaving out the filter named in `$except` (to count its options).
     *
     * @param  array<string, mixed>  $filters
     * @return HasMany<Quotation, Company>
     */
    private function filteredQuery(Company $company, array $filters, ?string $except = null): HasMany
    {
        $search = $filters['search'];

        return $company->quotations()
            ->when($search !== '', fn (Builder $query) => $query->where(fn (Builder $query) => $query
                ->whereLike('quotation_number', "%{$search}%")
                ->orWhereLike('name', "%{$search}%")
                ->orWhereLike('recipient_name', "%{$search}%")))
            ->when($except !== 'status' && $filters['status'] !== [], fn (Builder $query) => $query->whereIn('status', $filters['status']))
            ->when($except !== 'types' && $filters['types'] !== [], fn (Builder $query) => $query->whereIn('quotation_type_id', array_map('intval', $filters['types'])));
    }

    /**
     * The figures above the lists: every quotation, the drafts, those
     * sent, and how often the customers opened what they were sent.
     *
     * @return array{total: int, drafts: int, sent: int, sentThisMonth: int, opens: int}
     */
    private function summary(Company $company): array
    {
        $byStatus = $this->countBy($company->quotations(), 'status');

        return [
            'total' => (int) $byStatus->sum(),
            'drafts' => $byStatus->get('draft', 0),
            'sent' => $byStatus->get('sent', 0),
            'sentThisMonth' => $company->quotationSends()->where('created_at', '>=', $company->localNow()->startOfMonth()->utc())->count(),
            'opens' => (int) $company->quotationSends()->sum('open_count'),
        ];
    }

    /**
     * The editor: the page to edit (the quotation's, or its type's
     * template for a new one), the number it has or will get, and the
     * landlords and client companies on file to send it to. A new
     * quotation's number is only settled when it is saved.
     *
     * @param  array<string, mixed>|null  $prepared  What ECScout filled in for a new quotation.
     */
    private function editor(Company $company, User $user, QuotationType $type, ?Quotation $quotation, ?array $prepared = null): Response
    {
        return Inertia::render('Quotations/Editor', [
            'quotation' => $quotation ? [
                ...$quotation->only(['id', 'name', 'status', 'recipient_kind', 'landlord_id', 'client_id', 'recipient_name', 'recipient_phone', 'recipient_email']),
                'sendCount' => $quotation->sends()->count(),
            ] : null,
            'prepared' => $prepared,
            'type' => $type->only(['id', 'name']),
            'html' => $quotation ? $quotation->content_html : $type->template_html,
            'number' => $quotation ? $quotation->quotation_number : Quotation::nextNumber($company->id),
            'recipients' => [
                'landlord' => $company->landlords()->orderBy('name')->get(['id', 'name', 'phone', 'email'])->map(fn (Landlord $landlord) => $landlord->only(['id', 'name', 'phone', 'email'])),
                'company' => $company->clients()->where('client_type', 'company')->orderBy('name')->get(['id', 'name', 'phone', 'email'])->map(fn (Client $client) => $client->only(['id', 'name', 'phone', 'email'])),
            ],
            'company' => ['name' => $company->name],
            // The company's connected WhatsApp number, which sends the PDF by itself; null when sending opens the chat with a link.
            'whatsappNumber' => $company->whatsappAccount?->display_phone_number,
            'author' => $user->name,
            'today' => $company->localNow()->toDateString(),
        ]);
    }

    /**
     * Back to the editor after a save, with the send window open when the save was the first step of sending.
     */
    private function backToEditor(QuotationRequest $request, Quotation $quotation, string $message): RedirectResponse
    {
        $parameters = ['quotation' => $quotation->id, ...($request->validated('then') === 'send' ? ['send' => 1] : [])];

        return to_route('quotations.edit', $parameters)->with('success', $message);
    }
}
