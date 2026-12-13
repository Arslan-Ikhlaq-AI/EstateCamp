<?php

namespace Database\Factories;

use App\Models\Property;
use App\Models\UtilityMeter;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * An electricity meter of a property. Use water() for a water meter.
 *
 * @extends Factory<UtilityMeter>
 */
class UtilityMeterFactory extends Factory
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
            // Meters must share their property's company (enforced by a composite foreign key).
            'company_id' => fn (array $attributes) => Property::query()->whereKey($attributes['property_id'])->value('company_id'),
            'kind' => 'electricity',
            'meter_number' => fake()->unique()->numerify('########'),
            'account_number' => fake()->numerify('20########'),
            'provider' => 'DEWA',
            'location' => null,
        ];
    }

    public function water(): static
    {
        return $this->state(fn () => ['kind' => 'water']);
    }
}
