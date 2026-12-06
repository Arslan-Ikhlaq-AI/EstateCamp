<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

/**
 * One of the company's regional offices, added or changed on its page,
 * with the company's properties it looks after. Its name is unique within
 * the company. Without `property_ids` (switching it on or off from the
 * list) the office keeps its properties.
 */
class RegionalOfficeRequest extends CompanyScopedRequest
{
    protected ?string $recordParameter = 'regionalOffice';

    /**
     * The `is_active` switch arrives as text from the form; a code and country are kept in capitals.
     */
    protected function prepareForValidation(): void
    {
        $this->merge([
            'is_active' => $this->boolean('is_active', true),
            'code' => $this->filled('code') ? strtoupper(trim((string) $this->input('code'))) : null,
            'country_code' => $this->filled('country_code') ? strtoupper((string) $this->input('country_code')) : null,
        ]);
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:100', Rule::unique('regional_offices', 'name')->where('company_id', $this->companyId())->ignore($this->route('regionalOffice'))],
            'code' => ['nullable', 'string', 'max:20'],
            'country_code' => ['nullable', 'regex:/^[A-Z]{2}$/'],
            'city' => ['nullable', 'string', 'max:100'],
            'address' => ['nullable', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:40'],
            'email' => ['nullable', 'email', 'max:255'],
            'is_active' => ['boolean'],
            'property_ids' => ['sometimes', 'array'],
            'property_ids.*' => ['integer', 'distinct', Rule::exists('properties', 'id')->where('company_id', $this->companyId())->whereNull('deleted_at')],
        ];
    }
}
