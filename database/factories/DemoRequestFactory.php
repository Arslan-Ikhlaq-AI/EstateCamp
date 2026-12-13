<?php

namespace Database\Factories;

use App\Models\DemoRequest;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<DemoRequest>
 */
class DemoRequestFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'name' => fake()->name(),
            'email' => fake()->unique()->safeEmail(),
            'phone' => '+971 5'.fake()->numerify('# ### ####'),
            'company' => fake()->company().' L.L.C.',
            'rooms' => fake()->randomElement(DemoRequest::ROOMS),
            'message' => fake()->optional()->sentence(),
        ];
    }

    /**
     * A request the team has already called back.
     */
    public function contacted(): static
    {
        return $this->state(fn () => ['status' => 'contacted', 'contacted_at' => now()]);
    }
}
