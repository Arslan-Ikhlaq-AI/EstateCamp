<?php

namespace App\Http\Requests\Concerns;

use App\Http\Requests\LandlordRequest;
use App\Models\Landlord;
use Illuminate\Support\Arr;
use Illuminate\Validation\Rule;

/**
 * A new landlord entered on the property or head lease form (`new_landlord`,
 * used when `landlord_mode` is `new`): who they are and how to reach them,
 * plus the optional registration and bank details the landlord form takes.
 */
trait ValidatesNewLandlord
{
    /**
     * @return array<string, array<mixed>>
     */
    protected function newLandlordRules(): array
    {
        return [
            'new_landlord' => ['nullable', 'array'],
            'new_landlord.landlord_type' => ['required_if:landlord_mode,new', Rule::in(Landlord::TYPES)],
            'new_landlord.name' => ['required_if:landlord_mode,new', 'nullable', 'string', 'max:255'],
            'new_landlord.contact_person_name' => ['nullable', 'string', 'max:255'],
            'new_landlord.phone' => ['nullable', 'string', 'max:40'],
            'new_landlord.email' => ['nullable', 'email', 'max:255'],
            ...Arr::prependKeysWith(LandlordRequest::registrationAndBankRules(), 'new_landlord.'),
        ];
    }

    /**
     * @return array<string, string>
     */
    protected function newLandlordAttributes(): array
    {
        return [
            'new_landlord.landlord_type' => 'landlord type',
            'new_landlord.name' => 'landlord name',
            'new_landlord.contact_person_name' => 'contact person',
            'new_landlord.phone' => 'landlord phone',
            'new_landlord.email' => 'landlord email',
            'new_landlord.tax_registration_number' => 'tax registration number',
            'new_landlord.iban' => 'IBAN',
        ];
    }

    /**
     * Store the new landlord's IBAN as banks check it, the way the landlord
     * form does.
     */
    protected function normalizeNewLandlordIban(): void
    {
        $landlord = $this->input('new_landlord');

        if (is_array($landlord) && is_string($landlord['iban'] ?? null) && $landlord['iban'] !== '') {
            $this->merge(['new_landlord' => [...$landlord, 'iban' => LandlordRequest::normalizeIban($landlord['iban'])]]);
        }
    }
}
