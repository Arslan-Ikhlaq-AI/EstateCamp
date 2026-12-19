<?php

namespace App\Http\Requests;

use App\Models\QuotationSend;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * A quotation being sent: everything a draft has, then how it goes out (by
 * WhatsApp, by email, or both), the words sent with it, and its PDF, which
 * the browser made from the page as it looks on screen. WhatsApp needs a
 * number with its country code. Email needs an address and the pictures
 * of the quotation's pages, which the email shows in its body.
 */
class QuotationSendRequest extends QuotationRequest
{
    /**
     * The ticks arrive as text from the form.
     */
    protected function prepareForValidation(): void
    {
        parent::prepareForValidation();

        $this->merge([
            'by_whatsapp' => $this->boolean('by_whatsapp'),
            'by_email' => $this->boolean('by_email'),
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
            ...parent::rules(),
            'recipient_name' => ['required', 'string', 'max:160'],
            'by_whatsapp' => ['boolean'],
            'by_email' => ['boolean', function (string $attribute, mixed $value, Closure $fail): void {
                if (! $value && ! $this->boolean('by_whatsapp')) {
                    $fail('Choose how to send it: WhatsApp, email, or both.');
                }
            }],
            'recipient_phone' => ['nullable', 'required_if_accepted:by_whatsapp', 'string', 'max:30', function (string $attribute, mixed $value, Closure $fail): void {
                if ($this->boolean('by_whatsapp') && QuotationSend::whatsappNumber((string) $value) === null) {
                    $fail('Write the WhatsApp number with its country code, such as +971 50 123 4567.');
                }
            }],
            'recipient_email' => ['nullable', 'required_if_accepted:by_email', 'email', 'max:255'],
            'message' => ['nullable', 'string', 'max:1000'],
            'pdf' => ['required', 'file', 'mimes:pdf', 'max:'.QuotationSend::MAX_PDF_KB],
            'pages' => ['required', 'integer', 'min:1', 'max:200'],
            'page_images' => ['required_if_accepted:by_email', 'array', 'max:'.QuotationSend::MAX_EMAIL_PAGES],
            'page_images.*' => ['image', 'mimes:jpg,jpeg', 'max:4096'],
        ];
    }

    /**
     * {@inheritDoc}
     */
    public function messages(): array
    {
        return [
            ...parent::messages(),
            'recipient_name.required' => 'Write who the quotation is for.',
            'recipient_phone.required_if_accepted' => 'Write the WhatsApp number to send it to.',
            'recipient_email.required_if_accepted' => 'Write the email address to send it to.',
            'pdf.required' => 'The PDF could not be made. Try again.',
            'pdf.mimes' => 'The PDF could not be made. Try again.',
            'pdf.max' => 'The PDF is too large to send. Use fewer or smaller pictures.',
            'page_images.*' => 'The quotation could not be put in the email. Try again.',
            'page_images.*.*' => 'The quotation could not be put in the email. Try again.',
        ];
    }
}
