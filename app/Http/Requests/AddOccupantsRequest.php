<?php

namespace App\Http\Requests;

use App\Http\Requests\Concerns\ChoosesOccupantAgreement;
use App\Models\Occupant;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Adding one or more occupants to a running contract or short-term rental
 * at once, no more than it has room for. Only a name is needed for each
 * person; the rest can be filled in later.
 */
class AddOccupantsRequest extends CompanyScopedRequest
{
    use ChoosesOccupantAgreement;

    /**
     * The most people added in one go.
     */
    public const MAX_PEOPLE = 200;

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'agreement' => $this->agreementRules(isRequired: true),
            'people' => ['required', 'array', 'min:1', 'max:'.self::MAX_PEOPLE],
            'people.*.full_name' => ['required', 'string', 'max:255'],
            'people.*.phone' => ['nullable', 'string', 'max:40'],
            'people.*.id_type' => ['nullable', 'required_with:people.*.id_number', Rule::in(Occupant::ID_TYPES)],
            'people.*.id_number' => [
                'nullable', 'string', 'max:50', 'distinct:ignore_case',
                Rule::unique('occupants', 'id_number')->where('company_id', $this->companyId()),
            ],
            'people.*.nationality' => ['nullable', 'string', 'max:100'],
            'people.*.employee_number' => ['nullable', 'string', 'max:50'],
        ];
    }

    /**
     * The agreement must be running and have room for everyone added.
     *
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                $this->checkAgreement($validator);

                $agreement = $validator->errors()->isEmpty() ? $this->agreement() : null;

                if ($agreement === null) {
                    return;
                }

                $left = max(0, $agreement->people_count - $agreement->occupants()->count());

                if (count($this->input('people', [])) > $left) {
                    $number = $agreement->getAttribute($agreement::NUMBER_COLUMN);

                    $validator->errors()->add('people', $left === 0
                        ? "{$number} is full: all {$agreement->people_count} people are on it. Raise its number of people first."
                        : "{$number} has room for {$left} more ".($left === 1 ? 'person' : 'people').'. Remove the extra rows or raise its number of people.');
                }
            },
        ];
    }

    /**
     * Blank optional fields arrive as null, and an ID type without an ID number is dropped.
     */
    protected function prepareForValidation(): void
    {
        $this->merge([
            'people' => collect($this->input('people', []))
                ->map(function (mixed $person) {
                    if (! is_array($person)) {
                        return $person;
                    }

                    $person = array_map(fn (mixed $value) => is_string($value) && trim($value) === '' ? null : $value, $person);

                    return ($person['id_number'] ?? null) === null ? [...$person, 'id_type' => null] : $person;
                })
                ->all(),
        ]);
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'agreement' => 'contract',
            'people.*.full_name' => 'name',
            'people.*.phone' => 'phone',
            'people.*.id_type' => 'ID type',
            'people.*.id_number' => 'ID number',
            'people.*.nationality' => 'nationality',
            'people.*.employee_number' => 'employee number',
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'people.required' => 'Add at least one person.',
            'people.*.id_number.unique' => 'Another occupant already has this ID number.',
            'people.*.id_number.distinct' => 'This ID number is entered twice.',
        ];
    }
}
