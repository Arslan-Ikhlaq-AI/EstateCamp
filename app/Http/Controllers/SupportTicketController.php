<?php

namespace App\Http\Controllers;

use App\Http\Requests\SupportMessageRequest;
use App\Http\Requests\SupportTicketRequest;
use App\Mail\SupportMessageReceived;
use App\Mail\SupportTicketUpdated;
use App\Models\SupportAttachment;
use App\Models\SupportMessage;
use App\Models\SupportTicket;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * A user's own support tickets: opening one, reading the EstateCamp team's
 * answers and writing back. Each new message is also emailed to the team,
 * who answer from Admin\SupportTicketController.
 */
class SupportTicketController extends Controller
{
    /**
     * The form opening a ticket, knowing the page the user came from.
     */
    public function create(Request $request): Response
    {
        return Inertia::render('Help/TicketCreate', [
            'categories' => SupportTicket::CATEGORIES,
            'category' => in_array($request->query('about'), SupportTicket::CATEGORIES, true) ? $request->query('about') : 'problem',
            'page' => $request->string('page')->limit(200, '')->toString() ?: null,
            'maxFiles' => SupportAttachment::MAX_PER_MESSAGE,
        ]);
    }

    /**
     * Open a ticket, and email it to the team and a receipt to the user.
     */
    public function store(SupportTicketRequest $request): RedirectResponse
    {
        $user = $request->user();

        [$ticket, $message] = DB::transaction(function () use ($request, $user): array {
            $ticket = new SupportTicket($request->safe()->only(['category', 'subject', 'page']));
            $ticket->forceFill(['user_id' => $user->id, 'company_id' => $user->company_id])->save();

            return [$ticket, $ticket->addMessage($user, $request->validated('body'), $request->file('files', []))];
        });

        Mail::to(config('services.support.email'))->queue(new SupportMessageReceived($message));
        Mail::to($user)->queue(new SupportTicketUpdated($ticket));

        return to_route('support.show', $ticket)->with('success', "Ticket {$ticket->number()} was sent. We will answer you here and by email.");
    }

    /**
     * Show one of the user's tickets; opening it marks the answers as read.
     */
    public function show(Request $request, SupportTicket $supportTicket): Response
    {
        $this->ensureOwn($request, $supportTicket);

        if ($supportTicket->hasNews()) {
            $supportTicket->forceFill(['seen_by_user_at' => now()])->save();
        }

        return Inertia::render('Help/TicketShow', [
            'ticket' => self::details($supportTicket),
            'maxFiles' => SupportAttachment::MAX_PER_MESSAGE,
        ]);
    }

    /**
     * Write back on a ticket, which opens it again.
     */
    public function reply(SupportMessageRequest $request, SupportTicket $supportTicket): RedirectResponse
    {
        $this->ensureOwn($request, $supportTicket);

        $message = $supportTicket->addMessage($request->user(), $request->validated('body'), $request->file('files', []));

        Mail::to(config('services.support.email'))->queue(new SupportMessageReceived($message));

        return back()->with('success', 'Your message was sent.');
    }

    /**
     * Close a ticket once the user's problem is solved.
     */
    public function resolve(Request $request, SupportTicket $supportTicket): RedirectResponse
    {
        $this->ensureOwn($request, $supportTicket);

        $supportTicket->moveTo('resolved');

        return back()->with('success', "Ticket {$supportTicket->number()} is closed.");
    }

    /**
     * A photo or file sent on a ticket, for its user and the team.
     */
    public function attachment(Request $request, SupportAttachment $supportAttachment): StreamedResponse
    {
        $ticket = $supportAttachment->message->ticket;
        $disk = Storage::disk(SupportAttachment::DISK);

        abort_unless($request->user()->is_admin || $ticket->user_id === $request->user()->id, 404);
        abort_unless($disk->exists($supportAttachment->path), 404);

        return $disk->response($supportAttachment->path, $supportAttachment->name, ['Cache-Control' => 'private, max-age=3600', 'X-Content-Type-Options' => 'nosniff']);
    }

    /**
     * A ticket as the lists show it.
     *
     * @return array<string, mixed>
     */
    public static function summary(SupportTicket $ticket): array
    {
        return [
            ...$ticket->only(['id', 'category', 'subject', 'status', 'page']),
            'number' => $ticket->number(),
            'hasNews' => $ticket->hasNews(),
            'updatedAt' => $ticket->last_message_at?->toIso8601String(),
        ];
    }

    /**
     * A ticket with everything said on it.
     *
     * @return array<string, mixed>
     */
    public static function details(SupportTicket $ticket): array
    {
        return [
            ...self::summary($ticket),
            'messages' => $ticket->messages()->with(['user:id,name', 'attachments'])->get()->map(fn (SupportMessage $message) => [
                ...$message->only(['id', 'body']),
                'isFromTeam' => $message->is_from_team,
                'author' => $message->user?->name,
                'sentAt' => $message->created_at->toIso8601String(),
                'files' => $message->attachments->map(fn (SupportAttachment $file) => [
                    ...$file->only(['id', 'name', 'size']),
                    'isImage' => str_starts_with($file->mime_type, 'image/'),
                    'url' => route('support.attachment', $file->id),
                ]),
            ]),
        ];
    }

    /**
     * Answer 404 for someone else's ticket, so its existence is not revealed.
     */
    private function ensureOwn(Request $request, SupportTicket $ticket): void
    {
        abort_unless($ticket->user_id === $request->user()->id, 404);
    }
}
