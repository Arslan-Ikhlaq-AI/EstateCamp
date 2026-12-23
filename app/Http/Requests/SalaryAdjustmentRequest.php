<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Validator;

/**
 * Overtime or another addition, and a deduction such as an advance or a
 * fine, added by hand to a salary not yet paid in full (a bonus is given
 * with a payment instead, see SalaryPaymentRequest). A salary paid
 * in part cannot drop below what was already paid.
 */
class SalaryAdjustmentRequest extends CompanyScopedRequest
{
    protected ?string $recordParameter = 'salaryPayment';

    /**
     * Additions or deductions left empty are none.
     */
    protected function prepareForValidation(): void
    {
        $this->merge([
            'additions' => $this->filled('additions') ? $this->input('additions') : 0,
            'deductions' => $this->filled('deductions') ? $this->input('deductions') : 0,
        ]);
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'additions' => ['numeric', 'min:0', 'max:10000000'],
            'deductions' => ['numeric', 'min:0', 'max:10000000'],
            'note' => ['nullable', 'string', 'max:500'],
        ];
    }

    /**
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                $salary = $this->route('salaryPayment');

                if ($salary->isPaid()) {
                    $validator->errors()->add('salary', 'This salary is already paid. Mark it as unpaid to change it.');

                    return;
                }

                $pay = (float) $salary->earned_salary - (float) $salary->absence_deduction + (float) $this->input('additions') + (float) $salary->bonuses;

                if ($validator->errors()->has('deductions')) {
                    return;
                }

                if ((float) $this->input('deductions') > round($pay, 2)) {
                    $validator->errors()->add('deductions', 'The deductions are more than the pay for the month.');
                } elseif (round($pay - (float) $this->input('deductions'), 2) < (float) $salary->amount_paid) {
                    $validator->errors()->add('deductions', number_format((float) $salary->amount_paid, 2).' is already paid, so the net pay cannot be less than that.');
                }
            },
        ];
    }
}
