<?php

namespace App\Models;

use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * A conversation in a company's team chat: its room, which everyone at the
 * company is in, or one between two of its users. Who is in it is always
 * read from the users themselves, never from a list of its own, so people
 * are in the room from the day they are added and out of everything the
 * moment their sign-in ends. It is saved with its first message.
 */
#[Fillable(['company_id', 'key', 'user_one_id', 'user_two_id'])]
class ChatConversation extends Model
{
    /**
     * The `key` of a company's room.
     */
    public const ROOM = 'room';

    /**
     * The company's room, not saved yet when nothing was ever said there.
     */
    public static function roomOf(int $companyId): self
    {
        return self::firstOrNew(['company_id' => $companyId, 'key' => self::ROOM]);
    }

    /**
     * The conversation between two people of one company, not saved yet
     * when neither has written. Refused across companies.
     */
    public static function between(User $user, User $colleague): self
    {
        throw_unless(
            $user->company_id !== null && $user->company_id === $colleague->company_id && $user->isNot($colleague),
            AuthorizationException::class,
        );

        [$one, $two] = [min($user->id, $colleague->id), max($user->id, $colleague->id)];

        return self::firstOrNew(['company_id' => $user->company_id, 'key' => "{$one}-{$two}"], ['user_one_id' => $one, 'user_two_id' => $two]);
    }

    /**
     * The conversations `$user` is in: their company's room and their own
     * with colleagues.
     *
     * @param  Builder<self>  $query
     */
    #[Scope]
    protected function ofUser(Builder $query, User $user): void
    {
        $query->where('company_id', $user->company_id)
            ->where(fn (Builder $query) => $query
                ->where('key', self::ROOM)
                ->orWhere('user_one_id', $user->id)
                ->orWhere('user_two_id', $user->id));
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * @return HasMany<ChatMessage, $this>
     */
    public function messages(): HasMany
    {
        return $this->hasMany(ChatMessage::class);
    }

    /**
     * @return HasOne<ChatMessage, $this>
     */
    public function latestMessage(): HasOne
    {
        return $this->hasOne(ChatMessage::class)->latestOfMany();
    }

    /**
     * How far each person has read.
     *
     * @return HasMany<ChatRead, $this>
     */
    public function reads(): HasMany
    {
        return $this->hasMany(ChatRead::class);
    }

    public function isRoom(): bool
    {
        return $this->key === self::ROOM;
    }

    /**
     * Who `$userId` is talking to here; no one in particular in the room.
     */
    public function otherUserId(?int $userId): ?int
    {
        if ($this->isRoom()) {
            return null;
        }

        return $this->user_one_id === $userId ? $this->user_two_id : $this->user_one_id;
    }

    /**
     * Everyone who may read and write here now, and so everyone a message
     * is sent to.
     *
     * @return list<int>
     */
    public function memberIds(): array
    {
        return User::query()
            ->ableToChatIn($this->company_id)
            ->when(! $this->isRoom(), fn (Builder $query) => $query->whereKey([$this->user_one_id, $this->user_two_id]))
            ->pluck('id')
            ->all();
    }

    /**
     * Write `$body` here as `$sender`, who must be in the conversation; one
     * between two people takes messages only while both can read them.
     */
    public function say(User $sender, string $body): ChatMessage
    {
        $needed = $this->isRoom() ? [$sender->id] : [$this->user_one_id, $this->user_two_id];

        throw_unless(
            in_array($sender->id, $needed, true) && array_diff($needed, $this->memberIds()) === [],
            AuthorizationException::class,
        );

        // Two people writing first at the same moment still share one conversation.
        $conversation = $this->exists
            ? $this
            : self::createOrFirst($this->only(['company_id', 'key']), $this->only(['user_one_id', 'user_two_id']));

        $message = new ChatMessage(['body' => $body]);
        $message->user_id = $sender->id;
        $conversation->messages()->save($message);

        return $message->setRelation('conversation', $conversation);
    }

    /**
     * Note that `$user` has read up to message `$messageId`. Returns the
     * message they are now at, or null when they had already read that far.
     */
    public function markRead(User $user, int $messageId): ?int
    {
        $upTo = (int) $this->messages()->where('id', '<=', $messageId)->max('id');
        $read = $this->reads()->createOrFirst(['user_id' => $user->id]);

        $moved = $this->reads()->whereKey($read->id)->where('last_read_message_id', '<', $upTo)->update(['last_read_message_id' => $upTo]);

        return $moved > 0 ? $upTo : null;
    }

    /**
     * How many messages of others `$user` has not read in each of their
     * `$conversations`, by conversation id. What was said in the room
     * before they joined the company does not count.
     *
     * @param  Collection<int, self>  $conversations
     * @return Collection<int, int>
     */
    public static function unreadCounts(User $user, Collection $conversations): Collection
    {
        return DB::table('chat_messages')
            ->leftJoin('chat_reads', fn ($join) => $join
                ->on('chat_reads.chat_conversation_id', '=', 'chat_messages.chat_conversation_id')
                ->where('chat_reads.user_id', $user->id))
            ->whereIn('chat_messages.chat_conversation_id', $conversations->pluck('id'))
            ->whereRaw('chat_messages.id > coalesce(chat_reads.last_read_message_id, 0)')
            ->where(fn ($query) => $query->whereNull('chat_messages.user_id')->orWhere('chat_messages.user_id', '!=', $user->id))
            ->where('chat_messages.created_at', '>=', $user->created_at)
            ->groupBy('chat_messages.chat_conversation_id')
            ->selectRaw('chat_messages.chat_conversation_id, count(*) as unread')
            ->pluck('unread', 'chat_conversation_id')
            ->map(fn (int|string $count) => (int) $count);
    }
}
