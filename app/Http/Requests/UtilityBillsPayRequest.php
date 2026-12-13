<?php

namespace App\Http\Requests;

use App\Models\OtherPayment;
use App\Models\Property;
use App\Models\UtilityMeter;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Several meters' bills for one month paid at once from the utility bills
 * page: for each, the meter, how much, how and, if written down, the
 * reading; all paid on the same day. Each meter must be at a property the
 * user looks after, and a month is paid once per meter.
 */
class UtilityBillsPayRequest extends CompanyScopedRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'billing_month' => ['required', 'date_format:Y-m'],
            'paid_on' => ['required', 'date', 'before_or_equal:'.$this->companyToday()],
            'bills' => ['required', 'array', 'min:1', 'max:1000'],
            'bills.*.utility_meter_id' => [
                'required',
                'integer',
                'distinct',
                Rule::exists('utility_meters', 'id')->where('company_id', $this->companyId())->whereIn('property_id', $this->visiblePropertyIds()),
            ],
            'bills.*.amount' => ['required', 'numeric', 'gt:0', 'max:10000000'],
            'bills.*.method' => ['required', Rule::in(OtherPayment::METHODS), $this->paidOutInCash()],
            'bills.*.meter_reading' => ['nullable', 'string', 'max:30'],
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

                $paid = OtherPayment::query()
                    ->whereIn('utility_meter_id', collect($this->validated('bills'))->pluck('utility_meter_id'))
                    ->whereDate('billing_month', $this->billingMonth())
                    ->where('status', '!=', 'cancelled')
                    ->pluck('utility_meter_id')
                    ->all();

                foreach ($this->validated('bills') as $index => $bill) {
                    if (in_array($bill['utility_meter_id'], $paid, false)) {
                        $validator->errors()->add("bills.{$index}.amount", 'This bill is already paid for '.$this->billingMonth()->format('F Y').'.');
                    }
                }
            },
        ];
    }

    /**
     * The meters being paid, by id.
     *
     * @return Collection<int, UtilityMeter>
     */
    public function meters(): Collection
    {
        return UtilityMeter::query()->whereKey(collect($this->validated('bills'))->pluck('utility_meter_id'))->get()->keyBy('id');
    }

    /**
     * The first day of the month the bills are for.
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
            'billing_month' => 'month',
            'paid_on' => 'date paid',
            'bills.*.utility_meter_id' => 'meter',
            'bills.*.amount' => 'amount',
            'bills.*.method' => 'payment method',
            'bills.*.meter_reading' => 'meter reading',
        ];
    }

    /**
     * The company's properties the user looks after (every one, unless
     * limited to some camps).
     *
     * @return list<int>
     */
    private function visiblePropertyIds(): array
    {
        return Property::query()->where('company_id', $this->companyId())->pluck('id')->all();
    }
}
