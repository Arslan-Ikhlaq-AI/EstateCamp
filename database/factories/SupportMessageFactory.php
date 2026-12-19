<?php

namespace Database\Factories;

use App\Models\SupportMessage;
use App\Models\SupportTicket;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * What the ticket's user wrote.
 *
 * @extends Factory<SupportMessage>
 */
class SupportMessageFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'support_ticket_id' => SupportTicket::factory(),
            'user_id' => fn (array $attributes) => SupportTicket::find($attributes['support_ticket_id'])->user_id,
            'is_from_team' => false,
            'body' => fake()->sentence(),
        ];
    }
}
