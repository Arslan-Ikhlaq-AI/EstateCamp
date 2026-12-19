<?php

namespace App\Http\Controllers;

use App\Ai\Agents\EcScout;
use App\Mcp\Servers\EstateCampServer;
use App\Mcp\Tools\CompanyTool;
use App\Models\AssistantChat;
use App\Models\AssistantDraft;
use App\Models\AssistantQuestion;
use App\Models\User;
use Generator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Laravel\Ai\Exceptions\ProviderConnectionException;
use Laravel\Ai\Exceptions\ProviderOverloadedException;
use Laravel\Ai\Exceptions\RateLimitedException;
use Laravel\Ai\Models\ConversationMessage;
use Laravel\Ai\Responses\StreamedAgentResponse;
use Laravel\Ai\Streaming\Events\TextDelta;
use Laravel\Ai\Streaming\Events\ToolCall;
use Laravel\Ai\Streaming\Events\ToolResult;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

/**
 * ECScout, the company's AI assistant (Scout in the code): its page, the
 * user's own chats with it, and asking it a question, whose answer is sent
 * piece by piece as the AI writes it.
 */
class AssistantController extends Controller
{
    /**
     * The past chats listed beside the conversation.
     */
    private const LISTED_CHATS = 200;

    public function index(Request $request): Response
    {
        $company = $this->currentCompany($request);
        $user = $request->user();

        return Inertia::render('Assistant/Index', [
            'chats' => AssistantChat::query()
                ->ownedBy($user)
                ->has('messages')
                ->latest('updated_at')
                ->limit(self::LISTED_CHATS)
                ->get()
                ->map(self::summaryOf(...)),
            'tools' => collect(EstateCampServer::toolsFor($user))->map(fn (CompanyTool $tool) => $tool->name())->values(),
            'questionsLeft' => AssistantQuestion::leftThisMonth($company),
            'server' => [
                'address' => route('mcp'),
                'readTools' => collect(EstateCampServer::TOOLS)->map(fn (string $tool) => app($tool)->name())->values(),
                'keys' => AssistantKeyController::mayManage($request) ? AssistantKeyController::keysOf($company) : null,
            ],
        ]);
    }

    /**
     * The messages of one of the user's chats.
     */
    public function show(Request $request, string $chat): JsonResponse
    {
        $chat = $this->chat($request, $chat);

        return response()->json([
            'chat' => self::summaryOf($chat),
            'messages' => $this->details($request->user(), $chat->messages()->orderBy('id')->get()),
        ]);
    }

    /**
     * Ask ECScout a question, in a chat of the user's or a new one. Answers
     * with a stream of events, each a line of JSON: `chat` (the chat the
     * question is in), `tool` (a tool it is using), `text` (the next words),
     * then `done` with the whole answer as it was saved, or `error`.
     */
    public function ask(Request $request): StreamedResponse
    {
        $asked = $request->validate([
            'question' => ['required', 'string', 'max:4000'],
            'chat' => ['nullable', 'string', 'max:36'],
        ]);
        $user = $request->user();
        $company = $this->currentCompany($request);
        $chat = isset($asked['chat']) ? $this->chat($request, $asked['chat']) : null;
        $question = AssistantQuestion::ask($user);
        $chat ??= AssistantChat::start($user, $asked['question']);

        return response()->stream(function () use ($user, $company, $chat, $question, $asked): Generator {
            // An answer whose page was closed is still finished and saved, to be read in the chat later.
            ignore_user_abort(true);

            foreach ($this->answer($user, $chat, $question, $asked['question']) as $event) {
                yield 'data: '.json_encode($event, JSON_INVALID_UTF8_SUBSTITUTE | JSON_UNESCAPED_UNICODE)."\n\n";
            }

            yield 'data: '.json_encode(['type' => 'left', 'questions' => AssistantQuestion::leftThisMonth($company)])."\n\n";
        }, headers: [
            // Without these a server in front may hold the whole answer back until it is finished.
            'Cache-Control' => 'no-cache, no-transform',
            'Content-Type' => 'text/event-stream',
            'X-Accel-Buffering' => 'no',
        ]);
    }

    /**
     * Pin a chat above the others, or take the pin off.
     */
    public function update(Request $request, string $chat): JsonResponse
    {
        $chat = $this->chat($request, $chat);
        $isPinned = $request->validate(['pinned' => ['required', 'boolean']])['pinned'];

        // Pinning is not using the chat, so when it was last used stays.
        AssistantChat::withoutTimestamps(fn () => $chat->update(['pinned_at' => $isPinned ? now() : null]));

        return response()->json(['chat' => self::summaryOf($chat)]);
    }

    public function destroy(Request $request, string $chat): JsonResponse
    {
        $chat = $this->chat($request, $chat);

        $chat->messages()->delete();
        $chat->delete();

        return response()->json(['deleted' => true]);
    }

    /**
     * Keep whether an answer was good or bad, or take that back.
     */
    public function rate(Request $request, string $chat, string $message): JsonResponse
    {
        $rating = $request->validate(['rating' => ['present', 'nullable', Rule::in(['good', 'bad'])]])['rating'];

        $this->chat($request, $chat)->messages()->where('role', 'assistant')->findOrFail($message)->forceFill(['rating' => $rating])->save();

        return response()->json(['rating' => $rating]);
    }

    /**
     * Have ECScout answer, telling of each thing as it happens.
     *
     * @return Generator<int, array<string, mixed>>
     */
    private function answer(User $user, AssistantChat $chat, AssistantQuestion $question, string $text): Generator
    {
        yield ['type' => 'chat', 'chat' => self::summaryOf($chat)];

        $isSettled = false;

        try {
            $stream = (new EcScout($user))->continue($chat->id, as: $user)->stream($text);
            $stream->then(function (StreamedAgentResponse $response) use ($question, &$isSettled): void {
                $question->answered($response);
                $isSettled = true;
            });
            $hasText = false;
            $usedTools = false;

            foreach ($stream as $event) {
                if ($event instanceof ToolCall) {
                    yield ['type' => 'tool', 'name' => $event->toolCall->name];
                } elseif ($event instanceof ToolResult) {
                    $usedTools = true;
                } elseif ($event instanceof TextDelta && $event->delta !== '') {
                    // What is written after using a tool starts a new paragraph, as it is saved.
                    yield ['type' => 'text', 'text' => ($hasText && $usedTools ? "\n\n" : '').$event->delta];
                    $hasText = true;
                    $usedTools = false;
                }
            }

            $answer = $chat->messages()->where('role', 'assistant')->latest('id')->first();

            yield ['type' => 'done', 'message' => $this->details($user, collect([$answer])->filter())->first()];
        } catch (Throwable $exception) {
            report($exception);

            if (! $isSettled) {
                $question->failed();
            }

            $isBusy = $exception instanceof ProviderOverloadedException || $exception instanceof RateLimitedException || $exception instanceof ProviderConnectionException;

            yield ['type' => 'error', 'reason' => $isBusy ? 'busy' : 'failed'];
        }
    }

    /**
     * One of the user's own chats in this company; anyone else's is not found.
     */
    private function chat(Request $request, string $id): AssistantChat
    {
        return AssistantChat::query()->ownedBy($request->user())->findOrFail($id);
    }

    /**
     * Messages as the page shows them: what was said, which tools were used
     * and the forms filled in.
     *
     * @param  Collection<int, ConversationMessage>  $messages
     * @return Collection<int, array<string, mixed>>
     */
    private function details(User $user, Collection $messages): Collection
    {
        $draftIds = $messages->mapWithKeys(fn (ConversationMessage $message) => [$message->id => $this->draftIds($message)]);
        $drafts = AssistantDraft::query()
            ->whereKey($draftIds->flatten()->all())
            ->where('company_id', $user->company_id)
            ->where('user_id', $user->id)
            ->get()
            ->keyBy('id');

        return $messages->map(fn (ConversationMessage $message) => [
            'id' => $message->id,
            'role' => $message->role,
            'text' => (string) $message->content,
            ...($message->role === 'assistant' ? [
                'tools' => collect($message->tool_calls)->pluck('name')->values(),
                'drafts' => collect($draftIds[$message->id])->map(fn (string $id) => $drafts->get($id)?->card())->filter()->values(),
                'rating' => $message->rating,
                'isCutShort' => $message->status->value === 'failed',
            ] : []),
        ])->values();
    }

    /**
     * The forms filled in while writing `$message`.
     *
     * @return list<string>
     */
    private function draftIds(ConversationMessage $message): array
    {
        return collect($message->tool_calls)
            ->whereIn('name', collect(EstateCampServer::PREPARE_TOOLS)->map(fn (string $tool) => app($tool)->name()))
            ->map(fn (array $call) => is_string($call['result'] ?? null) ? json_decode($call['result'], true) : ($call['result'] ?? null))
            ->map(fn (mixed $result) => is_array($result) ? ($result['draft_id'] ?? null) : null)
            ->filter()
            ->values()
            ->all();
    }

    /**
     * @return array{id: string, title: string, isPinned: bool, usedAt: ?string}
     */
    private static function summaryOf(AssistantChat $chat): array
    {
        return ['id' => $chat->id, 'title' => $chat->title, 'isPinned' => $chat->pinned_at !== null, 'usedAt' => $chat->updated_at?->toIso8601String()];
    }
}
