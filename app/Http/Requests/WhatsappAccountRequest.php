<?php

namespace App\Http\Requests;

use App\Models\WhatsappAccount;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

/**
 * A company connecting its WhatsApp number: the ids Meta gives the number
 * and its WhatsApp Business Account, the access token, and the approved
 * template quotations are sent with. Once connected, the token may be left
 * empty to keep the one saved; the language only matters when the template
 * is approved in several.
 */
class WhatsappAccountRequest extends CompanyScopedRequest
{
    /**
     * Ids are kept without the spaces they are often copied with, and a template's name in small letters.
     */
    protected function prepareForValidation(): void
    {
        $this->merge([
            'phone_number_id' => preg_replace('/\s+/', '', (string) $this->input('phone_number_id')),
            'business_account_id' => preg_replace('/\s+/', '', (string) $this->input('business_account_id')),
            'access_token' => filled($this->input('access_token')) ? trim((string) $this->input('access_token')) : null,
            'template_name' => strtolower(trim((string) $this->input('template_name'))),
            'template_language' => filled($this->input('template_language')) ? trim((string) $this->input('template_language')) : null,
        ]);
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $isConnected = WhatsappAccount::query()->where('company_id', $this->companyId())->exists();

        return [
            'phone_number_id' => ['required', 'string', 'regex:/^\d{5,30}$/'],
            'business_account_id' => ['required', 'string', 'regex:/^\d{5,30}$/'],
            'access_token' => [Rule::requiredIf(! $isConnected), 'nullable', 'string', 'max:2000'],
            'template_name' => ['required', 'string', 'max:512', 'regex:/^[a-z0-9_]+$/'],
            'template_language' => ['nullable', 'string', 'regex:/^[a-z]{2,3}(_[A-Z]{2})?$/'],
        ];
    }

    /**
     * {@inheritDoc}
     */
    public function messages(): array
    {
        return [
            'phone_number_id.*' => 'Write the phone number ID from Meta: digits only, such as 106540352242922. It is not the phone number itself.',
            'business_account_id.*' => 'Write the WhatsApp Business Account ID from Meta: digits only.',
            'access_token.required' => 'Paste the access token from Meta.',
            'template_name.*' => 'Write the template’s name exactly as in WhatsApp Manager: small letters, digits and underscores, such as quotation.',
            'template_language.*' => 'Write the language as Meta shows it, such as en, en_US or ar.',
        ];
    }
}
