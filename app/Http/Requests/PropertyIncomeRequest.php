<?php

namespace App\Http\Requests;

use App\Http\Requests\Concerns\ValidatesVat;
use App\Models\PropertyIncome;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

/**
 * Money a property earned besides rent, added or corrected on its form:
 * its type, what it was for, who paid, how much, the day it was received
 * (not after today), how, and its receipt.
 */
class PropertyIncomeRequest extends CompanyScopedRequest
{
    use ValidatesVat;

    protected ?string $recordParameter = 'propertyIncome';

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'property_id' => ['required', 'integer', $this->existsInCompany('properties')],
            'type' => ['required', Rule::in(PropertyIncome::TYPES)],
            'title' => ['required', 'string', 'max:255'],
            'received_from' => ['nullable', 'string', 'max:255'],
            'amount' => ['required', 'numeric', 'gt:0', 'max:100000000'],
            'received_on' => ['required', 'date', 'before_or_equal:'.$this->companyToday()],
            'method' => ['required', Rule::in(PropertyIncome::METHODS)],
            'reference' => ['nullable', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:5000'],
            ...$this->vatRules(),
            'receipt' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:10240'],
            'remove_receipt' => ['nullable', 'boolean'],
        ];
    }

    /**
     * The income's own details, without its property or receipt.
     *
     * @return array<string, mixed>
     */
    public function details(): array
    {
        return $this->safe()->only(['type', 'title', 'received_from', 'amount', 'received_on', 'method', 'reference', 'notes']);
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [...$this->vatAttributes(), 'property_id' => 'property', 'received_from' => 'received from', 'received_on' => 'date', 'method' => 'payment method'];
    }
}
