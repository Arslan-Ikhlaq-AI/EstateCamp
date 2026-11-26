<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;

/**
 * Switching a user off, so they are signed out and may not sign in, or
 * back on, from the users list or their own page. Only someone who may
 * manage the user's access may do it, so no one switches themselves off.
 */
class UserActiveRequest extends CompanyScopedRequest
{
    protected ?string $recordParameter = 'user';

    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return parent::authorize() && $this->user()->canManageAccessOf($this->route('user'));
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'is_active' => ['required', 'boolean'],
        ];
    }
}
