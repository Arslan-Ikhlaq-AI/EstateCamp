<?php

namespace App\Http\Requests;

use App\Models\StaffMember;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Validator;

/**
 * Putting a user on the company's staff or taking them off it, from their
 * page. A super admin is never on the staff, and a staff sign-in without a
 * role stays on it, since that is where its access comes from.
 */
class UserStaffRequest extends CompanyScopedRequest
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
            'is_staff' => ['required', 'boolean'],
        ];
    }

    /**
     * Refuse a super admin on the staff, and a role-less staff sign-in off it.
     *
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                if ($validator->errors()->isNotEmpty()) {
                    return;
                }

                $user = $this->route('user');

                if ($this->boolean('is_staff') && StaffMember::staffRoleFor($user->role?->slug) === null) {
                    $validator->errors()->add('is_staff', 'Super admins are not added to the staff.');
                }

                if (! $this->boolean('is_staff') && $user->role === null) {
                    $validator->errors()->add('is_staff', 'Their sign-in comes from their staff record. Give them a role first.');
                }
            },
        ];
    }
}
