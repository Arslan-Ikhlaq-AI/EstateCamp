<?php

namespace App\Http\Requests\Admin;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

/**
 * A month's zip already sent, to be checked or imported, and whether
 * records removed in the app since should come back.
 */
class MonthImportRequest extends FormRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'upload' => ['required', 'uuid'],
            'file_name' => ['nullable', 'string', 'max:255'],
            'bring_back_removed' => ['sometimes', 'boolean'],
        ];
    }
}
