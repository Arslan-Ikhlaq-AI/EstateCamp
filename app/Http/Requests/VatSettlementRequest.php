<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;

/**
 * The day a year's VAT was received, or paid to the landlord: not after
 * today, or empty to put it back to not received or paid yet.
 */
class VatSettlementRequest extends CompanyScopedRequest
{
    protected ?string $recordParameter = 'vatEntry';

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return ['settled_on' => ['nullable', 'date', 'before_or_equal:'.$this->companyToday()]];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['settled_on' => 'VAT date'];
    }
}
