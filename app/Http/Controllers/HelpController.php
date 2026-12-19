<?php

namespace App\Http\Controllers;

use App\Models\HelpFile;
use App\Models\HelpGuide;
use App\Models\SupportTicket;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/**
 * The help centre: a video and a written guide for each page of the app,
 * and the ways to reach the EstateCamp team. Each user is offered the
 * guides of the pages they may open.
 */
class HelpController extends Controller
{
    /**
     * List the guides, the user's own tickets and the team's contacts.
     */
    public function index(Request $request): Response
    {
        $user = $request->user();

        return Inertia::render('Help/Index', [
            'guides' => HelpGuide::query()
                ->with('files')
                ->orderBy('sort_order')
                ->get()
                ->filter(fn (HelpGuide $guide) => $guide->isFor($user))
                ->map(fn (HelpGuide $guide) => [
                    ...$guide->only(['key', 'section', 'title', 'summary']),
                    'files' => $guide->filesByKind(),
                ])
                ->values(),
            'tickets' => SupportTicket::query()
                ->whereBelongsTo($user)
                ->latest('last_message_at')
                ->limit(20)
                ->get()
                ->map(fn (SupportTicket $ticket) => SupportTicketController::summary($ticket)),
            'contact' => [
                'email' => config('services.support.email'),
                'whatsapp' => preg_replace('/\D/', '', (string) config('services.support.whatsapp')) ?: null,
                'whatsappNumber' => config('services.support.whatsapp'),
            ],
        ]);
    }

    /**
     * Show one guide: its video, its steps and the guides next to it.
     */
    public function show(Request $request, HelpGuide $helpGuide): Response
    {
        $user = $request->user();

        abort_unless($helpGuide->isFor($user), 404);

        return Inertia::render('Help/Show', [
            'guide' => [
                ...$helpGuide->only(['key', 'section', 'title', 'menu', 'summary', 'steps', 'tips']),
                'files' => $helpGuide->load('files')->filesByKind(),
            ],
            'related' => HelpGuide::query()
                ->where('section', $helpGuide->section)
                ->whereKeyNot($helpGuide->id)
                ->orderBy('sort_order')
                ->get()
                ->filter(fn (HelpGuide $guide) => $guide->isFor($user))
                ->map(fn (HelpGuide $guide) => $guide->only(['key', 'title', 'summary']))
                ->values(),
        ]);
    }

    /**
     * A guide's video, cover, captions or document. Parts of a video can be
     * asked for, so it plays before it is all there and can be skipped through.
     */
    public function file(Request $request, string $name): BinaryFileResponse
    {
        $file = HelpFile::query()->holding($name)->with('guide')->firstOrFail();
        $disk = Storage::disk(HelpFile::DISK);
        $path = HelpFile::FOLDER."/{$name}";

        abort_unless($file->guide->isFor($request->user()) && $disk->exists($path), 404);

        $headers = ['Cache-Control' => 'private, max-age=86400', ...(Str::endsWith($name, '.vtt') ? ['Content-Type' => 'text/vtt; charset=utf-8'] : [])];

        return $request->boolean('download')
            ? response()->download($disk->path($path), "EstateCamp-{$name}", $headers)
            : response()->file($disk->path($path), $headers);
    }
}
