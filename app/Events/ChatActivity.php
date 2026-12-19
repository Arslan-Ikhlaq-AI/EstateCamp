<?php

namespace App\Events;

use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Contracts\Broadcasting\ShouldRescue;
use Illuminate\Foundation\Events\Dispatchable;

/**
 * Something that happened in the team chat, sent live to the people it is
 * for: a message, how far someone has read, or that someone is typing.
 *
 * It goes to each person's own private channel rather than to a channel of
 * the conversation, so the server decides who receives every single one:
 * someone switched off or moved out gets nothing more, even on a page they
 * still have open. Chat keeps working when Reverb is down (ShouldRescue);
 * the window then asks for news every few seconds.
 */
class ChatActivity implements ShouldBroadcastNow, ShouldRescue
{
    use Dispatchable, InteractsWithSockets;

    /**
     * @param  'message'|'read'|'typing'  $type
     * @param  array<string, mixed>  $details
     * @param  list<int>  $userIds  who it is sent to
     */
    public function __construct(private string $type, private array $details, private array $userIds) {}

    /**
     * @return list<PrivateChannel>
     */
    public function broadcastOn(): array
    {
        return array_map(fn (int $userId) => new PrivateChannel("chat.user.{$userId}"), $this->userIds);
    }

    public function broadcastAs(): string
    {
        return $this->type;
    }

    /**
     * @return array<string, mixed>
     */
    public function broadcastWith(): array
    {
        return $this->details;
    }
}
