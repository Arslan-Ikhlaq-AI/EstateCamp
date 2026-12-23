<?php

namespace App\Http\Requests;

use App\Models\SalaryPayment;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Salary paid: an amount towards one staff member's salary (what is left
 * of it, or part of it), or what is left of every salary in a month (which
 * then names the month as YYYY-MM), on a day, by a method, with a reference
 * such as the transfer or cheque number and, if there is one, a proof: a
 * screenshot, receipt or invoice.
 *
 * One staff member's payment can carry a bonus with what it is for, paid
 * on top of the amount, even on a salary already paid in full (the amount
 * is then nothing and the payment is the bonus alone).
 */
class SalaryPaymentRequest extends CompanyScopedRequest
{
    protected ?string $recordParameter = 'salaryPayment';

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            ...($this->route('salaryPayment')
                ? [
                    'amount' => ['required', 'numeric', 'min:0', 'max:100000000'],
                    'bonus' => ['nullable', 'numeric', 'min:0', 'max:10000000'],
                    'bonus_reason' => [Rule::requiredIf(fn () => $this->bonus() > 0), 'nullable', 'string', 'max:150'],
                ]
                : ['month' => ['required', 'date_format:Y-m']]),
            'paid_on' => ['required', 'date', 'before_or_equal:'.$this->companyToday()],
            'payment_method' => ['nullable', Rule::in(SalaryPayment::PAYMENT_METHODS), $this->paidOutInCash()],
            'reference' => ['nullable', 'string', 'max:100'],
            'proof' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:10240'],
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

                if (! $salary) {
                    return;
                }

                if ($salary->isPaid() && $this->bonus() <= 0) {
                    $validator->errors()->add('salary', 'This salary is already paid in full. You can still give a bonus.');
                } elseif (! $validator->errors()->hasAny(['amount', 'bonus']) && round((float) $this->input('amount') + $this->bonus(), 2) <= 0) {
                    $validator->errors()->add('amount', 'Enter the amount paid, a bonus, or both.');
                } elseif (! $validator->errors()->has('amount') && round((float) $this->input('amount'), 2) > $salary->remaining()) {
                    $validator->errors()->add('amount', 'Only '.number_format($salary->remaining(), 2).' of this salary is still to pay.');
                }
            },
        ];
    }

    /**
     * The bonus given with one staff member's payment, nothing when left empty.
     */
    public function bonus(): float
    {
        return $this->route('salaryPayment') && is_numeric($this->input('bonus')) ? max(0, round((float) $this->input('bonus'), 2)) : 0.0;
    }

    /**
     * The first day of the month being paid, when paying a whole month.
     */
    public function month(): CarbonImmutable
    {
        return CarbonImmutable::createFromFormat('Y-m-d', $this->validated('month').'-01')->startOfDay();
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['paid_on' => 'payment date', 'payment_method' => 'payment method', 'amount' => 'amount paid', 'bonus_reason' => 'reason for the bonus'];
    }
}
