<?php

namespace App\Http\Requests;

use App\Models\Settlement;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Money taken out of a commission, a deposit or extra income: the day (not
 * after today, nor before the money arrived) and how much, then either who
 * it was paid to and how, or, for a deposit, why the company keeps it.
 *
 * A deposit given back needs proof: a photo of the receipt the tenant
 * signed, a screenshot of the transfer, or a photo of the cheque (its back
 * if wanted). Elsewhere a photo is optional. HasSettlements::settle()
 * checks there is enough left.
 */
class SettlementRequest extends ExtraPaymentRecordRequest
{
    /**
     * Prepare the data for validation: paid out unless kept.
     */
    protected function prepareForValidation(): void
    {
        $this->merge(['type' => $this->input('type') === 'kept' ? 'kept' : 'paid']);
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $isDeposit = $this->route('kind') === 'deposit';
        $isPaid = $this->input('type') === 'paid';

        return [
            'type' => ['required', Rule::in($isDeposit ? ['paid', 'kept'] : ['paid'])],
            'settled_on' => ['required', 'date', 'before_or_equal:'.$this->companyToday()],
            'amount' => ['required', 'numeric', 'gt:0', 'max:100000000'],
            'paid_to' => [Rule::requiredIf($isPaid), 'nullable', 'string', 'max:255'],
            'method' => [Rule::requiredIf($isPaid), 'nullable', Rule::in(Settlement::METHODS), $this->paidOutInCash()],
            'reason' => [Rule::requiredIf(! $isPaid), 'nullable', Rule::in(Settlement::KEEP_REASONS)],
            'reference' => ['nullable', 'string', 'max:100'],
            'notes' => [Rule::requiredIf(! $isPaid && $this->input('reason') === 'other'), 'nullable', 'string', 'max:2000'],
            'front_image' => [Rule::requiredIf($isDeposit && $isPaid), 'nullable', 'image', 'max:8192'],
            'back_image' => ['nullable', 'image', 'max:8192'],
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
                    $validator->errors()->add('settled_on', "This was received on {$receivedOn->format('j M Y')}, so it cannot be settled before then.");
                }
            },
        ];
    }

    /**
     * What settle() takes: the fields and the photos, a back only for a
     * cheque paid out.
     *
     * @return array<string, mixed>
     */
    public function details(): array
    {
        $isCheque = $this->validated('type') === 'paid' && $this->validated('method') === 'cheque';

        return [
            ...$this->safe()->except(['front_image', 'back_image']),
            'front_image' => $this->file('front_image'),
            'back_image' => $isCheque ? $this->file('back_image') : null,
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['settled_on' => 'date', 'paid_to' => 'paid to', 'method' => 'how it was paid', 'front_image' => 'photo', 'back_image' => 'back photo'];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'front_image.required' => match ($this->input('method')) {
                'bank_transfer' => 'Add a screenshot of the transfer.',
                'cheque' => 'Add a photo of the cheque.',
                default => 'Add a photo of the receipt the tenant signed.',
            },
            'reason.required' => 'Choose why the money is kept.',
            'notes.required' => 'Say what the money is kept for.',
        ];
    }
}
