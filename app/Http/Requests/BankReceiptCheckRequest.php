<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Validator;

/**
 * An admin checking money a short-term tenant paid into the bank against
 * the account: approving it, or sending it back to the camp boss with an
 * optional reason. Only bank transfers and card payments not voided can be
 * checked; only the admins who confirm the camp boss's cash may do it.
 */
class BankReceiptCheckRequest extends CompanyScopedRequest
{
    protected ?string $recordParameter = 'rentalPayment';

    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return parent::authorize() && Gate::allows('property_payments.short_term_bank');
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'reason' => ['nullable', 'string', 'max:255'],
        ];
    }

    /**
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                $payment = $this->route('rentalPayment');

                if ($payment->isVoid()) {
                    $validator->errors()->add('reason', 'This payment was already sent back or voided.');
                } elseif (! in_array($payment->method, $payment::BANK_METHODS, true)) {
                    $validator->errors()->add('reason', 'Only bank transfers and card payments are checked against the bank.');
                } elseif ($this->routeIs('rental-payments.verify') && $payment->verified_at !== null) {
                    $validator->errors()->add('reason', 'This payment is already approved.');
                }
            },
        ];
    }
}
