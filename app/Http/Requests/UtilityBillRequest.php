<?php

namespace App\Http\Requests;

use App\Models\OtherPayment;
use App\Models\Property;
use App\Models\UtilityMeter;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * A meter's bill for one month paid from the property's payments page:
 * how much, how, on which day and, if written down, the meter reading.
 * A month is paid once per meter; an undone bill frees it again.
 */
class UtilityBillRequest extends CompanyScopedRequest
{
    protected ?string $recordParameter = 'property';

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'utility_meter_id' => ['required', 'integer', Rule::exists('utility_meters', 'id')->where('property_id', $this->property()->id)],
            'billing_month' => ['required', 'date_format:Y-m'],
            'amount' => ['required', 'numeric', 'gt:0', 'max:10000000'],
            'method' => ['required', Rule::in(OtherPayment::METHODS), $this->paidOutInCash()],
            'paid_on' => ['required', 'date', 'before_or_equal:'.$this->companyToday()],
            'meter_reading' => ['nullable', 'string', 'max:30'],
        ];
    }

    /**
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                if ($validator->errors()->isNotEmpty()) {
                    return;
                }

                $isPaid = OtherPayment::query()
                    ->where('utility_meter_id', $this->validated('utility_meter_id'))
                    ->whereDate('billing_month', $this->billingMonth())
                    ->where('status', '!=', 'cancelled')
                    ->exists();

                if ($isPaid) {
                    $validator->errors()->add('amount', 'This meter\'s bill for '.$this->billingMonth()->format('F Y').' is already paid.');
                }
            },
        ];
    }

    public function meter(): UtilityMeter
    {
        return $this->property()->utilityMeters()->findOrFail($this->validated('utility_meter_id'));
    }

    /**
     * The first day of the month the bill is for.
     */
    public function billingMonth(): Carbon
    {
        return Carbon::createFromFormat('Y-m-d', $this->input('billing_month').'-01')->startOfDay();
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'utility_meter_id' => 'meter',
            'billing_month' => 'month',
            'method' => 'payment method',
            'paid_on' => 'date paid',
            'meter_reading' => 'meter reading',
        ];
    }

    private function property(): Property
    {
        return $this->route('property');
    }
}
