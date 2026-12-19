<?php

namespace App\Models;

use Database\Factories\ChatMessageFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One message in the team chat. What it says is encrypted in the database
 * with the app's key, so a copy of the database alone cannot be read.
 * Messages are written with ChatConversation::say(), which checks who may.
 */
#[Fillable(['body'])]
class ChatMessage extends Model
{
    /** @use HasFactory<ChatMessageFactory> */
    use HasFactory;

    /**
     * The longest message, in characters.
     */
    public const MAX_LENGTH = 4000;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'body' => 'encrypted',
        ];
    }

    /**
     * @return BelongsTo<ChatConversation, $this>
     */
    public function conversation(): BelongsTo
    {
        return $this->belongsTo(ChatConversation::class, 'chat_conversation_id');
    }

    /**
     * Who wrote it; none once their account is deleted.
     *
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * The message as the chat window reads it. `toUserId` is who it was
     * written to, or null in the company's room.
     *
     * @return array{id: int, userId: int|null, toUserId: int|null, body: string, sentAt: string}
     */
    public function forChat(): array
    {
        return [
            'id' => $this->id,
            'userId' => $this->user_id,
            'toUserId' => $this->conversation->otherUserId($this->user_id),
            'body' => $this->body,
            'sentAt' => $this->created_at->toIso8601String(),
        ];
    }
}
