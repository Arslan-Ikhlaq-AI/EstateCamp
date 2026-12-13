<?php

namespace App\Http\Requests;

use App\Models\Commission;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\Rule;

/**
 * A commission or deposit left for later has arrived: in cash with a photo
 * of the receipt, by bank transfer with a screenshot, or by a cheque with
 * its number, bank, date and both sides photographed.
 */
class ExtraPaymentReceiveRequest extends ExtraPaymentRecordRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $isCheque = $this->input('method') === 'cheque';

        return [
            'received_on' => ['required', 'date', 'before_or_equal:'.$this->companyToday()],
            'method' => ['required', Rule::in(Commission::METHODS)],
            'cheque_number' => [Rule::requiredIf($isCheque), 'nullable', 'string', 'max:30'],
            'bank_name' => [Rule::requiredIf($isCheque), 'nullable', 'string', 'max:255'],
            'cheque_date' => [Rule::requiredIf($isCheque), 'nullable', 'date'],
            'front_image' => ['required', 'image', 'max:8192'],
            'back_image' => [Rule::requiredIf($isCheque), 'nullable', 'image', 'max:8192'],
        ];
    }

    /**
     * How the money came, as ComesWithAgreement::receive() takes it.
     *
     * @return array{method: string, cheque_number: ?string, bank_name: ?string, cheque_date: ?string, front_image: ?UploadedFile, back_image: ?UploadedFile}
     */
    public function details(): array
    {
        return [
            'method' => $this->validated('method'),
            'cheque_number' => $this->validated('cheque_number'),
            'bank_name' => $this->validated('bank_name'),
            'cheque_date' => $this->validated('cheque_date'),
            'front_image' => $this->file('front_image'),
            'back_image' => $this->file('back_image'),
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['received_on' => 'date received', 'method' => 'how it was paid', 'bank_name' => 'bank', 'front_image' => 'photo', 'back_image' => 'back photo'];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'front_image.required' => match ($this->input('method')) {
                'bank_transfer' => 'Add a screenshot of the transfer.',
                'cheque' => 'Add a photo of the front of the cheque.',
                default => 'Add a photo of the receipt.',
            },
            'back_image.required' => 'Add a photo of the back of the cheque.',
        ];
    }
}
