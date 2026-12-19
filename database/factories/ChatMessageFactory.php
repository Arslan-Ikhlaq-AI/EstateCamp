<?php

namespace Database\Factories;

use App\Models\ChatConversation;
use App\Models\ChatMessage;
use App\Models\Company;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * A message one of a company's users wrote in its room.
 *
 * @extends Factory<ChatMessage>
 */
class ChatMessageFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'user_id' => User::factory()->for(Company::factory()),
            'chat_conversation_id' => fn (array $attributes) => ChatConversation::firstOrCreate([
                'company_id' => User::findOrFail($attributes['user_id'])->company_id,
                'key' => ChatConversation::ROOM,
            ])->id,
            'body' => fake()->sentence(),
        ];
    }
}
