<?php

namespace App\Http\Requests;

use App\Models\SupportTicket;
use Illuminate\Validation\Rule;

/**
 * A new support ticket: what it is about, a short title, the page it
 * happened on and the first message.
 */
class SupportTicketRequest extends SupportMessageRequest
{
    /**
     * {@inheritDoc}
     */
    public function rules(): array
    {
        return [
            'category' => ['required', 'string', Rule::in(SupportTicket::CATEGORIES)],
            'subject' => ['required', 'string', 'max:160'],
            'page' => ['nullable', 'string', 'max:200'],
            ...parent::rules(),
        ];
    }

    /**
     * {@inheritDoc}
     */
    public function messages(): array
    {
        return [
            'subject.required' => 'Write a short title, such as “I cannot save a contract”.',
            ...parent::messages(),
        ];
    }
}
