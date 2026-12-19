<?php

use App\Models\User;
use Illuminate\Support\Facades\Broadcast;

/*
| The team chat's live channels. Each person's messages reach them on their
| own private channel, which nobody else can listen to; a company's channel
| only tells who is online, and only to the people of that company.
*/

Broadcast::channel('chat.user.{userId}', fn (User $user, int $userId): bool => $user->canChat() && $user->id === $userId);

Broadcast::channel('chat.company.{companyId}', fn (User $user, int $companyId): array|false => $user->canChat() && $user->company_id === $companyId ? ['id' => $user->id] : false);
