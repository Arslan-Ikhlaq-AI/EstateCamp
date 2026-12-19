<?php

namespace Database\Factories;

use App\Models\Company;
use App\Models\WhatsappAccount;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * A connected WhatsApp number whose approved template has two blanks: the
 * customer's name and the quotation's number.
 *
 * @extends Factory<WhatsappAccount>
 */
class WhatsappAccountFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'company_id' => Company::factory(),
            'phone_number_id' => '106540352242922',
            'business_account_id' => '102290129340398',
            'access_token' => 'EAAG-test-token',
            'template_name' => 'quotation',
            'template_language' => 'en',
            'template_variables' => ['1', '2'],
            'display_phone_number' => '+971 4 555 0100',
            'verified_name' => 'Horizon Camps',
            'verified_at' => now(),
        ];
    }
}
