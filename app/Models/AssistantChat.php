<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Str;
use Laravel\Ai\Models\Conversation;

/**
 * One user's chat with ECScout, in the company they were working in. Nobody
 * else may open it, their admin included. The messages are written by the
 * AI package as they are answered.
 */
class AssistantChat extends Conversation
{
    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['pinned_at' => 'datetime'];
    }

    /**
     * `$user`'s own chats in the company they are working in now.
     *
     * @param  Builder<self>  $query
     */
    #[Scope]
    protected function ownedBy(Builder $query, User $user): void
    {
        $query->where('company_id', $user->company_id)
            ->where('participant_type', $user->getMorphClass())
            ->where('participant_id', $user->id);
    }

    /**
     * Start a chat of `$user`'s, titled with its first question.
     */
    public static function start(User $user, string $question): self
    {
        return self::create([
            'id' => (string) Str::uuid7(),
            'company_id' => $user->company_id,
            'participant_type' => $user->getMorphClass(),
            'participant_id' => $user->id,
            'title' => Str::limit(Str::squish($question), 60, '…', preserveWords: true),
        ]);
    }
}
