<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Validator;

/**
 * Approving a cheque in one step, on a given day: its money moved, into
 * the company's account or out of it.
 */
class ChequeSettleRequest extends CompanyScopedRequest
{
    protected ?string $recordParameter = 'cheque';

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'date' => ['required', 'date', 'before_or_equal:'.$this->companyToday()],
            'note' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * Only a cheque not yet cleared, bounced or cancelled.
     *
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                $cheque = $this->route('cheque');

                if (! $cheque->canBeSettled()) {
                    $validator->errors()->add('cheque', 'This cheque cannot be approved now.');
                } elseif ($cheque->direction === 'issued' && $this->user()->paysOutInCashOnly()) {
                    $validator->errors()->add('cheque', 'A camp boss pays money out in cash only, so cannot mark a cheque paid out.');
                }
            },
        ];
    }
}
