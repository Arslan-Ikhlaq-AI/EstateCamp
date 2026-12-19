<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Controllers\SupportTicketController as UserSupportTicketController;
use App\Http\Requests\Admin\SupportTicketStatusRequest;
use App\Http\Requests\SupportMessageRequest;
use App\Mail\SupportTicketUpdated;
use App\Models\SupportAttachment;
use App\Models\SupportTicket;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Mail;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The EstateCamp team's inbox: the support tickets of every company, where
 * platform admins answer and close them. Answers reach the user on the
 * ticket and by email.
 */
class SupportTicketController extends Controller
{
    /**
     * How many tickets one page may show, as the list's page-size picker offers.
     *
     * @var list<int>
     */
    private const PAGE_SIZES = [10, 25, 50];

    /**
     * List the tickets: those waiting for an answer first, longest waiting
     * at the top, then the rest, newest first.
     */
    public function index(Request $request): Response
    {
        $status = in_array($request->query('status'), SupportTicket::STATUSES, true) ? $request->query('status') : null;
        $perPage = in_array($request->integer('perPage'), self::PAGE_SIZES, true) ? $request->integer('perPage') : self::PAGE_SIZES[0];
        $counts = SupportTicket::query()->toBase()->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status');

        return Inertia::render('Admin/SupportTickets', [
            'tickets' => SupportTicket::query()
                ->when($status, fn ($query) => $query->where('status', $status))
                ->with(['user:id,name,email', 'company:id,name'])
                ->orderByRaw("case when status = 'open' then 0 else 1 end")
                ->orderByRaw("case when status = 'open' then last_message_at end asc")
                ->orderByDesc('last_message_at')
                ->paginate($perPage)
                ->withQueryString()
                ->through(fn (SupportTicket $ticket) => self::withSender($ticket, UserSupportTicketController::summary($ticket))),
            'counts' => [
                'all' => (int) $counts->sum(),
                ...collect(SupportTicket::STATUSES)->mapWithKeys(fn (string $key) => [$key => (int) ($counts[$key] ?? 0)]),
            ],
            'filters' => ['status' => $status ?? 'all', 'perPage' => $perPage],
        ]);
    }

    /**
     * Show a ticket with everything said on it.
     */
    public function show(SupportTicket $supportTicket): Response
    {
        $supportTicket->load(['user:id,name,email', 'company:id,name']);

        return Inertia::render('Admin/SupportTicketShow', [
            'ticket' => self::withSender($supportTicket, UserSupportTicketController::details($supportTicket)),
            'maxFiles' => SupportAttachment::MAX_PER_MESSAGE,
        ]);
    }

    /**
     * Answer a ticket, on the ticket and by email.
     */
    public function reply(SupportMessageRequest $request, SupportTicket $supportTicket): RedirectResponse
    {
        $message = $supportTicket->addMessage($request->user(), $request->validated('body'), $request->file('files', []), isFromTeam: true);

        Mail::to($supportTicket->user)->queue(new SupportTicketUpdated($supportTicket, $message));

        return back()->with('success', "Your answer was sent to {$supportTicket->user->name}.");
    }

    /**
     * Move a ticket to another status.
     */
    public function update(SupportTicketStatusRequest $request, SupportTicket $supportTicket): RedirectResponse
    {
        $supportTicket->moveTo($request->validated('status'));

        return back()->with('success', "Ticket {$supportTicket->number()} was saved.");
    }

    /**
     * `$details` of a ticket with who sent it and from which company.
     *
     * @param  array<string, mixed>  $details
     * @return array<string, mixed>
     */
    private static function withSender(SupportTicket $ticket, array $details): array
    {
        return [
            ...$details,
            'sender' => $ticket->user->only(['name', 'email']),
            'company' => $ticket->company?->name,
        ];
    }
}
