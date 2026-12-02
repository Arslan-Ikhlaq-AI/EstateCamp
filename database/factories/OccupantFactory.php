<?php

namespace Database\Factories;

use App\Models\Company;
use App\Models\Contract;
use App\Models\Occupant;
use App\Models\RoomRental;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Occupant>
 */
class OccupantFactory extends Factory
{
    /**
     * Define the model's default state: a person on file, not under any
     * contract or short-term rental yet.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'company_id' => Company::factory(),
            'full_name' => fake()->name('male'),
            'phone' => fake()->numerify('+971 5# ### ####'),
            'nationality' => fake()->randomElement(['Indian', 'Pakistani', 'Bangladeshi', 'Nepali', 'Filipino']),
            'id_type' => 'passport',
            'id_number' => fake()->unique()->bothify('??#######'),
        ];
    }

    /**
     * Indicate that the occupant lives under the given client contract or
     * short-term rental, in its company.
     */
    public function on(Contract|RoomRental $agreement): static
    {
        return $this->state(fn (array $attributes) => [
            'company_id' => $agreement->company_id,
            'contract_id' => $agreement instanceof Contract ? $agreement->id : null,
            'room_rental_id' => $agreement instanceof RoomRental ? $agreement->id : null,
        ]);
    }
}
