<?php

namespace Database\Factories;

use App\Models\Company;
use App\Models\Quotation;
use App\Models\QuotationType;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * A draft quotation for a company that is not on file, written from a type
 * of the same company.
 *
 * @extends Factory<Quotation>
 */
class QuotationFactory extends Factory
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
            'quotation_type_id' => fn (array $attributes) => QuotationType::factory()->state(['company_id' => $attributes['company_id']]),
            'quotation_number' => fn (array $attributes) => Quotation::nextNumber($attributes['company_id']),
            'name' => 'Rooms for 40 staff',
            'status' => 'draft',
            'recipient_kind' => 'company',
            'recipient_name' => 'Bluewave Logistics',
            'recipient_phone' => '+971 50 123 4567',
            'recipient_email' => 'daniel@bluewave.example',
            'content_html' => '<!DOCTYPE html><html><head><title>Quotation</title></head><body><h1>Quotation</h1><p>Prepared for <span data-qf="client_name">Bluewave Logistics</span>.</p></body></html>',
        ];
    }

    /**
     * Sent at least once.
     */
    public function sent(): static
    {
        return $this->state(['status' => 'sent', 'last_sent_at' => now()]);
    }
}
