<?php

namespace App\Http\Requests;

use App\Models\PropertyIncome;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * A property income cancelled, or counted as received again.
 */
class PropertyIncomeStatusRequest extends CompanyScopedRequest
{
    protected ?string $recordParameter = 'propertyIncome';

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'status' => ['required', Rule::in(PropertyIncome::STATUSES)],
        ];
    }

    /**
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                $income = $this->route('propertyIncome');

                if ($income->status === $this->input('status')) {
                    $validator->errors()->add('status', "{$income->income_number} is already {$this->input('status')}.");
                }
            },
        ];
    }
}
