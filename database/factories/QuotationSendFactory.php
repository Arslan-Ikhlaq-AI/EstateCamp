<?php

namespace Database\Factories;

use App\Models\Quotation;
use App\Models\QuotationSend;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * A quotation sent by email, with the details of its quotation. The PDF's
 * file is not written: store one at `pdf_path` when a test reads it.
 *
 * @extends Factory<QuotationSend>
 */
class QuotationSendFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'quotation_id' => Quotation::factory()->sent(),
            'company_id' => fn (array $attributes) => Quotation::findOrFail($attributes['quotation_id'])->company_id,
            'token' => QuotationSend::newToken(),
            'name' => fn (array $attributes) => Quotation::findOrFail($attributes['quotation_id'])->name,
            'recipient_kind' => 'company',
            'recipient_name' => 'Bluewave Logistics',
            'recipient_email' => 'daniel@bluewave.example',
            'by_email' => true,
            'message' => 'Please find our quotation attached.',
            'snapshot_html' => '<!DOCTYPE html><html><body><h1>Quotation</h1></body></html>',
            'pdf_path' => fn (array $attributes) => QuotationSend::FOLDER."/{$attributes['company_id']}/sent/".fake()->uuid().'.pdf',
        ];
    }
}
