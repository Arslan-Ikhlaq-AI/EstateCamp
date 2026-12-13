<?php

namespace App\Http\Requests;

use App\Models\RoomRental;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * A tenant moving out: the day they leave, any deposit handed back, how,
 * and a photo proving it: the receipt the tenant signed, the transfer
 * screenshot or the cheque's front (its back too, if wanted).
 */
class RoomRentalEndRequest extends CompanyScopedRequest
{
    protected ?string $recordParameter = 'roomRental';

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $rental = $this->route('roomRental');
        $isRefunded = (float) $this->input('deposit_refunded') > 0;

        return [
            'moved_out_on' => ['required', 'date', 'after:'.$rental->start_date->toDateString(), 'before_or_equal:'.today()->addDays(60)->toDateString()],
            'deposit_refunded' => ['nullable', 'numeric', 'min:0', 'max:10000000'],
            'deposit_refund_method' => ['nullable', 'required_with:deposit_refunded', Rule::in(RoomRental::REFUND_METHODS), $this->paidOutInCash()],
            'deposit_refund_front' => [Rule::requiredIf($isRefunded), 'nullable', 'image', 'max:8192'],
            'deposit_refund_back' => ['nullable', 'image', 'max:8192'],
            'note' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /**
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                if (! $this->route('roomRental')->isActive()) {
                    $validator->errors()->add('moved_out_on', 'This rental has already ended.');
                }
            },
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'moved_out_on' => 'move-out date',
            'deposit_refunded' => 'deposit handed back',
            'deposit_refund_method' => 'refund method',
            'deposit_refund_front' => 'photo',
            'deposit_refund_back' => 'back photo',
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'moved_out_on.after' => 'The tenant can move out from the day after the rental started.',
            'deposit_refund_front.required' => match ($this->input('deposit_refund_method')) {
                'bank_transfer' => 'Add a screenshot of the transfer.',
                'cheque' => 'Add a photo of the cheque.',
                default => 'Add a photo of the receipt the tenant signed.',
            },
        ];
    }
}
