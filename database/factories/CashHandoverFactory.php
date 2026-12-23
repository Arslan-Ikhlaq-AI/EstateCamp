<?php

namespace Database\Factories;

use App\Models\CashHandover;
use App\Models\Property;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * A camp boss's cash at a property confirmed by an admin, all of it taken.
 * Use keeping() for one where part was left with the camp boss.
 *
 * @extends Factory<CashHandover>
 */
class CashHandoverFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $collected = fake()->randomElement([1000, 2500, 5000]);

        return [
            'property_id' => Property::factory(),
            // Handovers must share their property's company (enforced by a composite foreign key).
            'company_id' => fn (array $attributes) => Property::query()->whereKey($attributes['property_id'])->value('company_id'),
            'collected' => $collected,
            'spent' => 0,
            'kept_before' => 0,
            'due' => $collected,
            'received' => $collected,
            'kept' => 0,
        ];
    }

    /**
     * `$amount` of what was due was left with the camp boss.
     */
    public function keeping(float $amount): static
    {
        return $this->state(fn (array $attributes) => ['received' => $attributes['due'] - $amount, 'kept' => $amount]);
    }
}
