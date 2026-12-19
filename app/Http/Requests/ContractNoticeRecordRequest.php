<?php

namespace App\Http\Requests;

use App\Models\ContractNotice;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

/**
 * A client's answer about their contract ending, written down by staff.
 */
class ContractNoticeRecordRequest extends CompanyScopedRequest
{
    protected ?string $recordParameter = 'contract';

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'answer' => ['required', Rule::in(ContractNotice::ANSWERS)],
            'note' => ['nullable', 'string', 'max:1000'],
        ];
    }
}
