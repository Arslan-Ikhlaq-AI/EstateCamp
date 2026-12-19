<?php

namespace App\Http\Requests;

use App\Models\Quotation;
use App\Models\QuotationType;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

/**
 * A quotation saved as a draft: its name, who it is for (a landlord or a
 * company, on file or just typed in, with their WhatsApp number and
 * email), and its page as edited. A new one names the type it is written
 * from. `then` asks to go on to sending once it is saved.
 */
class QuotationRequest extends CompanyScopedRequest
{
    protected ?string $recordParameter = 'quotation';

    /**
     * Only the record matching who the quotation is for is kept.
     */
    protected function prepareForValidation(): void
    {
        $this->merge([
            'landlord_id' => $this->input('recipient_kind') === 'landlord' ? $this->input('landlord_id') : null,
            'client_id' => $this->input('recipient_kind') === 'company' ? $this->input('client_id') : null,
        ]);
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'quotation_type_id' => [Rule::requiredIf($this->route('quotation') === null), 'integer', $this->existsInCompany('quotation_types')],
            'name' => ['required', 'string', 'max:160'],
            'recipient_kind' => ['required', 'string', Rule::in(Quotation::RECIPIENT_KINDS)],
            'landlord_id' => ['nullable', 'integer', $this->existsInCompany('landlords')],
            'client_id' => ['nullable', 'integer', $this->existsInCompany('clients')],
            'recipient_name' => ['nullable', 'string', 'max:160'],
            'recipient_phone' => ['nullable', 'string', 'max:30'],
            'recipient_email' => ['nullable', 'email', 'max:255'],
            'content_html' => ['required', 'string', 'max:'.QuotationType::MAX_HTML_LENGTH],
            'then' => ['nullable', 'string', Rule::in(['send'])],
        ];
    }

    /**
     * {@inheritDoc}
     */
    public function messages(): array
    {
        return [
            'name.required' => 'Give the quotation a name, so you can find it again.',
            'recipient_email.email' => 'This does not look like an email address.',
            'content_html.max' => 'The quotation is too large. Add its pictures with the Picture button instead of pasting them in.',
        ];
    }

    /**
     * What is saved on the quotation itself.
     *
     * @return array<string, mixed>
     */
    public function quotationDetails(): array
    {
        return $this->safe()->only(['name', 'recipient_kind', 'landlord_id', 'client_id', 'recipient_name', 'recipient_phone', 'recipient_email', 'content_html']);
    }
}
