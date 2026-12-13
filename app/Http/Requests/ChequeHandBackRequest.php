<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Validator;

/**
 * Handing a settled cheque kept in the office back to the client, on a day.
 */
class ChequeHandBackRequest extends CompanyScopedRequest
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
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                $cheque = $this->route('cheque');

                if (! $cheque->isSettledOtherwise() || $cheque->custody !== 'office') {
                    $validator->errors()->add('cheque', 'Only a settled cheque kept in the office can be handed back.');
                }
            },
        ];
    }
}
