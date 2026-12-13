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
                ? ['amount' => ['required', 'numeric', 'gt:0', 'max:100000000']]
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

                if ($salary?->isPaid()) {
                    $validator->errors()->add('salary', 'This salary is already paid in full.');
                } elseif ($salary && ! $validator->errors()->has('amount') && round((float) $this->input('amount'), 2) > $salary->remaining()) {
                    $validator->errors()->add('amount', 'Only '.number_format($salary->remaining(), 2).' of this salary is still to pay.');
                }
            },
        ];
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
        return ['paid_on' => 'payment date', 'payment_method' => 'payment method', 'amount' => 'amount paid'];
    }
}
