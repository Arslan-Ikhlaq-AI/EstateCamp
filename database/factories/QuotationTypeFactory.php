<?php

namespace Database\Factories;

use App\Models\Company;
use App\Models\QuotationType;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * A type of quotation with a short template that has two blanks.
 *
 * @extends Factory<QuotationType>
 */
class QuotationTypeFactory extends Factory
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
            'name' => 'Room quotation',
            'description' => 'Rooms offered to a company for its staff.',
            'template_html' => '<!DOCTYPE html><html><head><title>Quotation</title><style>body { font-family: Arial, sans-serif; }</style></head><body><h1>Quotation {{quotation_number}}</h1><p>Prepared for {{client_name}}.</p></body></html>',
        ];
    }
}
