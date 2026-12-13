<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Validator;

/**
 * A security deposit used for the agreement's last rent: the day and how
 * much. Deposit::useForRent() checks the deposit and the rent left to pay.
 */
class DepositRentRequest extends ExtraPaymentRecordRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'settled_on' => ['required', 'date', 'before_or_equal:'.$this->companyToday()],
            'amount' => ['required', 'numeric', 'gt:0', 'max:100000000'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /**
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                $receivedOn = $this->record()->received_on;

                if ($validator->errors()->isEmpty() && $receivedOn?->gt($this->date('settled_on'))) {
                    $validator->errors()->add('settled_on', "The deposit was received on {$receivedOn->format('j M Y')}, so it cannot be used before then.");
                }
            },
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['settled_on' => 'date'];
    }
}
