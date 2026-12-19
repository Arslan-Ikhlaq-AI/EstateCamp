<?php

namespace App\Http\Requests;

use App\Models\QuotationType;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

/**
 * A type of quotation, added or changed on its page: its name, a line
 * about when it is used, and its template as a whole HTML page. The name
 * is unique among the company's types.
 */
class QuotationTypeRequest extends CompanyScopedRequest
{
    protected ?string $recordParameter = 'quotationType';

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'name' => [
                'required', 'string', 'max:120',
                Rule::unique('quotation_types', 'name')->where('company_id', $this->companyId())->whereNull('deleted_at')->ignore($this->route('quotationType')),
            ],
            'description' => ['nullable', 'string', 'max:255'],
            'template_html' => ['required', 'string', 'max:'.QuotationType::MAX_HTML_LENGTH],
        ];
    }

    /**
     * {@inheritDoc}
     */
    public function messages(): array
    {
        return [
            'name.required' => 'Give the type a name, such as “Room quotation”.',
            'name.unique' => 'You already have a type with this name.',
            'template_html.required' => 'Add the template first: upload its HTML file, paste it, or start from the ready-made one.',
            'template_html.max' => 'The template is too large. Add its pictures with the Picture button instead of writing them into the HTML.',
        ];
    }
}
