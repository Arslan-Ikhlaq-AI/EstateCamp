<?php

namespace App\Http\Requests\Admin;

use App\Models\DemoRequest;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Where a platform admin moves a demo request: new, contacted or closed.
 */
class DemoRequestStatusRequest extends FormRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'status' => ['required', 'string', Rule::in(DemoRequest::STATUSES)],
        ];
    }
}
