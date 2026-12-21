<?php

namespace App\Http\Controllers;

use App\Events\ChatActivity;
use App\Http\Requests\ChatMessageRequest;
use App\Models\ChatConversation;
use App\Models\ChatMessage;
use App\Models\ChatRead;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * The team chat: the company's room and messages between two colleagues.
 *
 * A request never names a company or a conversation, only a `$thread`:
 * "room" for the signed-in user's own company, or the id of a colleague.
 * The company always comes from the sign-in, so nobody else's chat can be
 * asked for; another company's user is simply not found.
 */
class ChatController extends Controller
{
    /**
     * How many messages are read at a time.
     */
    private const PAGE_SIZE = 30;

    /**
     * Everyone at the company, and the user's conversations with the last
     * message and the unread count of each.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $conversations = ChatConversation::query()->ofUser($user)->with('latestMessage')->get()->whereNotNull('latestMessage');
        $unread = ChatConversation::unreadCounts($user, $conversations);

        // How far the other person has read, for the ticks on the user's own messages.
        $readByOther = ChatRead::query()
            ->whereIn('chat_conversation_id', $conversations->reject->isRoom()->pluck('id'))
            ->where('user_id', '!=', $user->id)
            ->pluck('last_read_message_id', 'chat_conversation_id');

        return response()->json([
            // Whose chat this is, for a tab left open from another sign-in in the same browser.
            'me' => ['userId' => $user->id, 'companyId' => $user->company_id],
            'people' => $this->people($user),
            'threads' => $conversations->values()->map(fn (ChatConversation $conversation) => [
                'id' => $conversation->otherUserId($user->id) ?? ChatConversation::ROOM,
                'last' => $conversation->latestMessage->setRelation('conversation', $conversation)->forChat(),
                'unread' => $unread->get($conversation->id, 0),
                'readByOther' => (int) $readByOther->get($conversation->id, 0),
            ]),
        ]);
    }

    /**
     * The latest messages of a conversation, oldest first, or those before
     * message `before`.
     */
    public function messages(Request $request, string $thread): JsonResponse
    {
        $before = $request->validate(['before' => ['nullable', 'integer', 'min:1']])['before'] ?? null;
        $conversation = $this->conversation($request->user(), $thread);

        $messages = $conversation->exists
            ? $conversation->messages()
                ->when($before, fn (Builder $query) => $query->where('id', '<', $before))
                ->latest('id')
                ->limit(self::PAGE_SIZE + 1)
                ->get()
            : collect();

        return response()->json([
            'messages' => $messages->take(self::PAGE_SIZE)->reverse()->values()->map(fn (ChatMessage $message) => $message->setRelation('conversation', $conversation)->forChat()),
            'hasMore' => $messages->count() > self::PAGE_SIZE,
        ]);
    }

    /**
     * Send a message to the room or to a colleague.
     */
    public function store(ChatMessageRequest $request, string $thread): JsonResponse
    {
        $message = $this->conversation($request->user(), $thread)->say($request->user(), $request->validated('body'));

        broadcast(new ChatActivity('message', $message->forChat(), $message->conversation->memberIds()))->toOthers();

        return response()->json($message->forChat(), Response::HTTP_CREATED);
    }

    /**
     * Note how far the user has read. A colleague sees it as the ticks on
     * their messages; in the room only the user's other devices are told.
     */
    public function read(Request $request, string $thread): Response
    {
        $messageId = $request->validate(['message_id' => ['required', 'integer', 'min:1']])['message_id'];
        $conversation = $this->conversation($request->user(), $thread);
        $upTo = $conversation->exists ? $conversation->markRead($request->user(), $messageId) : null;

        if ($upTo !== null) {
            $details = ['userId' => $request->user()->id, 'toUserId' => $conversation->otherUserId($request->user()->id), 'messageId' => $upTo];

            broadcast(new ChatActivity('read', $details, $conversation->isRoom() ? [$request->user()->id] : $conversation->memberIds()))->toOthers();
        }

        return response()->noContent();
    }

    /**
     * Tell the others that the user is typing.
     */
    public function typing(Request $request, string $thread): Response
    {
        $userId = $request->user()->id;
        $conversation = $this->conversation($request->user(), $thread);
        $others = array_values(array_diff($conversation->memberIds(), [$userId]));

        broadcast(new ChatActivity('typing', ['userId' => $userId, 'toUserId' => $conversation->otherUserId($userId)], $others))->toOthers();

        return response()->noContent();
    }

    /**
     * The conversation `$thread` names for `$user`. Anyone who is not a
     * colleague, at another company or nowhere, answers 404 alike.
     */
    private function conversation(User $user, string $thread): ChatConversation
    {
        if ($thread === ChatConversation::ROOM) {
            return ChatConversation::roomOf($user->company_id);
        }

        return ChatConversation::between($user, User::query()->where('company_id', $user->company_id)->whereKeyNot($user->id)->findOrFail((int) $thread));
    }

    /**
     * Everyone at `$user`'s company with their job, whether they are a super
     * admin of it, and whether they can still be written to. Those who left are only there to put a name to
     * what they said.
     *
     * @return list<array{id: int, name: string, role: string|null, isSuperAdmin: bool, isActive: bool}>
     */
    private function people(User $user): array
    {
        $activeIds = User::query()->ableToChatIn($user->company_id)->pluck('id')->flip();

        return User::query()
            ->where('company_id', $user->company_id)
            // A camp boss may write to everyone, also to staff of camps that are not theirs.
            ->with(['role:id,name,slug', 'staffMember' => fn ($query) => $query->withoutGlobalScope('camps')->select(['id', 'user_id', 'staff_role_id'])->with('role:id,name')])
            ->orderBy('name')
            ->get(['id', 'name', 'user_role_id', 'is_admin'])
            ->map(fn (User $person) => [
                'id' => $person->id,
                'name' => $person->name,
                'role' => $person->role?->name ?? $person->staffMember?->role?->name,
                'isSuperAdmin' => $person->hasFullAccess(),
                'isActive' => $activeIds->has($person->id),
            ])
            ->all();
    }
}
