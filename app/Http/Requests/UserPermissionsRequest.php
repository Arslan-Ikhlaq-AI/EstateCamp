<?php

namespace App\Http\Requests;

use App\Models\User;
use App\Models\UserRole;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

/**
 * A user's name and email, role, camps and permissions, changed on their
 * page, with a new password to sign in with when one is typed and whether
 * they may sign in at all. A staff member's sign-in may go without a role,
 * keeping only what the access level on their staff record opens.
 */
class UserPermissionsRequest extends CompanyUserRequest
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
     * The "choose permissions myself" switch arrives as text from the form.
     */
    protected function prepareForValidation(): void
    {
        $this->merge([
            'custom' => $this->boolean('custom'),
            'is_active' => $this->boolean('is_active', $this->route('user')->is_active ?? true),
        ]);
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $user = $this->route('user');

        return [
            // Sent from the user's page; left out, their name and email stay as they are.
            'first_name' => ['sometimes', 'required', 'string', 'max:120'],
            'last_name' => ['sometimes', 'required', 'string', 'max:120'],
            'email' => ['required_with:first_name', 'email', 'max:255', Rule::unique(User::class, 'email')->ignore($user)],
            'role' => [$user->staffMember !== null ? 'nullable' : 'required', Rule::in(array_keys(UserRole::BUILT_IN)), $this->givableRole($user->role?->slug)],
            ...$this->campRules(),
            'password' => ['nullable', 'string', Password::defaults()],
            'is_active' => ['boolean'],
            'custom' => ['boolean'],
            'permissions' => ['array'],
            'permissions.*' => ['string', 'distinct', Rule::in(User::allPermissions())],
        ];
    }

    /**
     * The permission list to store: null to follow the role, or what was
     * ticked of what the signed-in user may give, with whatever else the
     * user already had kept as it was (pages the company has switched off
     * included), so no one takes away what they could not give.
     *
     * @return list<string>|null
     */
    public function chosenPermissions(): ?array
    {
        if (! $this->validated('custom') || $this->validated('role') === UserRole::SUPER_ADMIN) {
            return null;
        }

        $user = $this->route('user');

        return $this->withinGivable($this->validated('permissions', []), $user->hasCustomPermissions() ? $user->permissions : $user->defaultPermissions());
    }
}
