<?php

namespace App\Http\Requests\Admin;

use App\Models\Company;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * The pages a platform admin switches off for a company (a few pages can
 * never be, see `always_on` in config/permissions.php), and whether the
 * company counts its extra payments as revenue, and its plan with the
 * limits it is kept to, which can differ from the plan's usual ones.
 */
class CompanyFeaturesRequest extends FormRequest
{
    /**
     * What the form's fields are called in its messages.
     *
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'plan_price' => 'price',
            'plan_ends_on' => 'last day of the plan',
            'unit_limit' => 'number of rooms',
            'user_limit' => 'number of users',
            'assistant_daily_questions' => 'AI questions a day',
        ];
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $switchable = array_diff(collect(Company::features())->flatten()->all(), config('permissions.always_on'));

        return [
            'disabled_features' => ['present', 'array'],
            'disabled_features.*' => ['string', 'distinct', Rule::in($switchable)],
            'extra_payments_in_revenue' => ['sometimes', 'boolean'],
            'plan' => ['sometimes', 'nullable', 'string', Rule::in(array_keys(config('plans.plans')))],
            'billing_cycle' => ['sometimes', 'nullable', Rule::in(Company::BILLING_CYCLES)],
            'plan_price' => ['sometimes', 'nullable', 'integer', 'between:0,100000000'],
            // Left empty, the plan never ends.
            'plan_ends_on' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            // Left empty, there is no limit.
            'unit_limit' => ['sometimes', 'nullable', 'integer', 'between:1,1000000'],
            'user_limit' => ['sometimes', 'nullable', 'integer', 'between:1,100000'],
            'assistant_daily_questions' => ['sometimes', 'nullable', 'integer', 'between:1,100000'],
            'has_team_chat' => ['sometimes', 'boolean'],
        ];
    }
}
