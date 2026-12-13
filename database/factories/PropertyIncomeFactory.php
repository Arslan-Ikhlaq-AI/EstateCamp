<?php

namespace Database\Factories;

use App\Models\Property;
use App\Models\PropertyIncome;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * Money a property earned besides rent, received today in cash.
 *
 * @extends Factory<PropertyIncome>
 */
class PropertyIncomeFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'property_id' => Property::factory(),
            // Incomes must share their property's company (enforced by a composite foreign key).
            'company_id' => fn (array $attributes) => Property::query()->whereKey($attributes['property_id'])->value('company_id'),
            'income_number' => fn () => 'PI-'.now()->year.'-'.fake()->unique()->numerify('####'),
            'type' => fake()->randomElement(['parking', 'laundry', 'damages']),
            'title' => fake()->randomElement(['Parking for October', 'Laundry tokens', 'Broken window charge']),
            'received_from' => fake()->name(),
            'amount' => fake()->randomElement([100, 250, 600, 1500]),
            'status' => 'received',
            'received_on' => today(),
            'method' => 'cash',
        ];
    }

    /**
     * Paid into the bank by transfer.
     */
    public function byTransfer(): static
    {
        return $this->state(fn () => ['method' => 'bank_transfer']);
    }
}
