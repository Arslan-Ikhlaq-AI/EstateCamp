<?php

namespace App\Http\Requests;

use App\Http\Requests\Concerns\ChoosesOccupantAgreement;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Validator;

/**
 * Moving an occupant onto a running contract or short-term rental, or
 * taking them off theirs (`agreement` empty).
 */
class PlaceOccupantRequest extends CompanyScopedRequest
{
    use ChoosesOccupantAgreement;

    protected ?string $recordParameter = 'occupant';

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'agreement' => $this->agreementRules(isRequired: false),
        ];
    }

    /**
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [fn (Validator $validator) => $this->checkAgreement($validator)];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'agreement' => 'contract',
        ];
    }
}
