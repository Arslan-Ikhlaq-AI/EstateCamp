<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Validator;

/**
 * An admin receiving, on its own row, cash an area manager took from a
 * tenant and has held since. The camp boss's cash is settled in the
 * property's handover instead; only the admins who confirm cash may do it.
 */
class CashReceiptHandOverRequest extends CompanyScopedRequest
{
    protected ?string $recordParameter = 'rentalPayment';

    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return parent::authorize() && Gate::allows('property_payments.confirm_cash');
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [];
    }

    /**
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                if (! $this->route('rentalPayment')->isWithAreaManager()) {
                    $validator->errors()->add('receipt', 'Only cash still with an area manager is received on its own.');
                }
            },
        ];
    }
}
