<?php

namespace App\Http\Requests;

use App\Http\Requests\Concerns\ChoosesOccupantAgreement;
use App\Models\Occupant;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Changing an occupant's details, and the contract or short-term rental
 * they live under (or none).
 */
class OccupantRequest extends CompanyScopedRequest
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
            'full_name' => ['required', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:40'],
            'id_type' => ['nullable', 'required_with:id_number', Rule::in(Occupant::ID_TYPES)],
            'id_number' => [
                'nullable', 'string', 'max:50',
                Rule::unique('occupants', 'id_number')->where('company_id', $this->companyId())->ignore($this->route('occupant')),
            ],
            'nationality' => ['nullable', 'string', 'max:100'],
            'employee_number' => ['nullable', 'string', 'max:50'],
            'notes' => ['nullable', 'string', 'max:5000'],
        ];
    }

    /**
     * An ID type without an ID number is dropped.
     */
    protected function prepareForValidation(): void
    {
        if (blank($this->input('id_number'))) {
            $this->merge(['id_type' => null]);
        }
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
            'full_name' => 'name',
            'id_type' => 'ID type',
            'id_number' => 'ID number',
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'id_number.unique' => 'Another occupant already has this ID number.',
        ];
    }
}
