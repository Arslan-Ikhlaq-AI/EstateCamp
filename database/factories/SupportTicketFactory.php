<?php

namespace Database\Factories;

use App\Models\SupportTicket;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * A problem waiting for the team's answer, without messages.
 *
 * @extends Factory<SupportTicket>
 */
class SupportTicketFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'category' => 'problem',
            'subject' => 'I cannot save a contract',
            'status' => 'open',
            'last_message_at' => now(),
            'seen_by_user_at' => now(),
        ];
    }
}
