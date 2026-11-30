<?php

namespace App\Http\Requests;

use App\Models\Landlord;
use App\Rules\Iban;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

class LandlordRequest extends CompanyScopedRequest
{
    protected ?string $recordParameter = 'landlord';

    /**
     * A landlord's registration and bank details, all optional. The property
     * and head lease forms take them too when they add a new landlord.
     *
     * @return array<string, list<string|Iban>>
     */
    public static function registrationAndBankRules(): array
    {
        return [
            'trade_license_number' => ['nullable', 'string', 'max:255'],
            'id_number' => ['nullable', 'string', 'max:50'],
            'tax_registration_number' => ['nullable', 'digits:15'],
            'bank_name' => ['nullable', 'string', 'max:255'],
            'account_name' => ['nullable', 'string', 'max:255'],
            'iban' => ['nullable', new Iban],
        ];
    }

    /**
     * An IBAN without spaces and in capitals, as banks print it in groups.
     */
    public static function normalizeIban(string $iban): string
    {
        return strtoupper(preg_replace('/\s+/', '', $iban));
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'landlord_type' => ['required', Rule::in(Landlord::TYPES)],
            'name' => ['required', 'string', 'max:255'],
            'contact_person_name' => ['nullable', 'string', 'max:255'],
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:40'],
            ...self::registrationAndBankRules(),
            'address' => ['nullable', 'string', 'max:2000'],
            'notes' => ['nullable', 'string', 'max:5000'],
        ];
    }

    /**
     * Store the IBAN as banks check it.
     */
    protected function prepareForValidation(): void
    {
        if ($this->filled('iban')) {
            $this->merge(['iban' => self::normalizeIban((string) $this->input('iban'))]);
        }
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'landlord_type' => 'landlord type',
            'tax_registration_number' => 'tax registration number',
            'iban' => 'IBAN',
        ];
    }
}
