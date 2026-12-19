<?php

namespace Database\Factories;

use App\Models\Contract;
use App\Models\ContractNotice;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * An email asking a client about their contract, not answered yet.
 *
 * @extends Factory<ContractNotice>
 */
class ContractNoticeFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'contract_id' => Contract::factory()->active(),
            'company_id' => fn (array $attributes) => Contract::findOrFail($attributes['contract_id'])->company_id,
            'ends_on' => fn (array $attributes) => Contract::findOrFail($attributes['contract_id'])->end_date,
            'token' => ContractNotice::newToken(),
            'recipient_email' => 'daniel@bluewave.example',
        ];
    }
}
