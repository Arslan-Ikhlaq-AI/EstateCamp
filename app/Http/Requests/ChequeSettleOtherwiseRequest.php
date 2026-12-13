<?php

namespace App\Http\Requests;

use App\Models\Cheque;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Settling a collected or submitted client contract cheque by cash or bank
 * transfer instead: the day, how it was paid, a photo or file of the proof,
 * and whether the cheque is kept in the office or handed back now.
 */
class ChequeSettleOtherwiseRequest extends CompanyScopedRequest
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
            'method' => ['required', Rule::in(Cheque::SETTLEMENT_METHODS)],
            'date' => ['required', 'date', 'before_or_equal:'.$this->companyToday()],
            'custody' => ['required', Rule::in(Cheque::CUSTODY)],
            'proof' => ['required', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:10240'],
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
                if (! $this->route('cheque')->canBeSettledOtherwise()) {
                    $validator->errors()->add('cheque', 'Only a collected or submitted client contract cheque can be settled by cash or transfer.');
                }
            },
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['method' => 'how it was settled', 'custody' => 'where the cheque is', 'proof' => 'proof of payment'];
    }
}
