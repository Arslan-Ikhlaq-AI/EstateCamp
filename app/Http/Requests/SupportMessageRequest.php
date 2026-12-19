<?php

namespace App\Http\Requests;

use App\Models\SupportAttachment;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

/**
 * A message on a support ticket, from its user or from the team, with up to
 * a few photos or PDFs.
 */
class SupportMessageRequest extends FormRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'body' => ['required', 'string', 'max:5000'],
            'files' => ['nullable', 'array', 'max:'.SupportAttachment::MAX_PER_MESSAGE],
            'files.*' => ['file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:10240'],
        ];
    }

    /**
     * Get custom messages for validator errors.
     *
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'body.required' => 'Write your message first.',
            'files.max' => 'Send up to '.SupportAttachment::MAX_PER_MESSAGE.' files at a time.',
            'files.*.mimes' => 'Send photos (JPG, PNG or WebP) or PDF files.',
            'files.*.max' => 'Each file can be up to 10 MB.',
            'files.*.uploaded' => 'A file could not be uploaded. Try a smaller one.',
        ];
    }
}
