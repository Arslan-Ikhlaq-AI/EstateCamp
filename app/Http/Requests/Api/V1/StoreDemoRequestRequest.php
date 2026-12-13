<?php

namespace App\Http\Requests\Api\V1;

use App\Models\DemoRequest;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * A demo request as the website sends it, checked again here: the website
 * is trusted to call, not to send clean data.
 */
class StoreDemoRequestRequest extends FormRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'string', 'email', 'max:190'],
            'phone' => ['required', 'string', 'max:40', 'regex:/^[0-9+()\-\s]{7,40}$/'],
            'company' => ['required', 'string', 'max:160'],
            'rooms' => ['required', 'string', Rule::in(DemoRequest::ROOMS)],
            'message' => ['nullable', 'string', 'max:2000'],
        ];
    }
}
