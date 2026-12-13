<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Validator;

/**
 * A super admin taking a cheque marked cleared or bounced by mistake back
 * to unpaid, on a given day, with a note.
 */
class ChequeReopenRequest extends CompanyScopedRequest
{
    protected ?string $recordParameter = 'cheque';

    /**
     * Only super admins, and only for the company's own cheques.
     */
    public function authorize(): bool
    {
        return parent::authorize() && $this->user()->can('put-cheques-straight');
    }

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
     * Only a cheque marked cleared, or bounced and not replaced.
     *
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                if (! $this->route('cheque')->canBeReopened()) {
                    $validator->errors()->add('cheque', 'Only a cleared or bounced cheque can be marked unpaid.');
                }
            },
        ];
    }
}
