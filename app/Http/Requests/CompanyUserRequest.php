<?php

namespace App\Http\Requests;

use App\Models\User;
use App\Models\UserRole;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

/**
 * A user added to the company from the users page: their first and last
 * name, their role (and for an area manager or camp boss, the properties
 * they look after), the password they sign in with, which is also emailed
 * to them, and the permissions ticked for them (their role's own when left
 * as they were).
 */
class CompanyUserRequest extends CompanyScopedRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'first_name' => ['required', 'string', 'max:120'],
            'last_name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:255', Rule::unique(User::class, 'email')],
            'role' => ['required', Rule::in(array_keys(UserRole::BUILT_IN)), $this->givableRole()],
            'password' => ['required', 'string', Password::defaults()],
            ...$this->campRules(),
            'permissions' => ['nullable', 'array'],
            'permissions.*' => ['string', 'distinct', Rule::in(User::allPermissions())],
        ];
    }

    /**
     * The new user's full name, as they are shown everywhere.
     */
    public function fullName(): string
    {
        return trim($this->validated('first_name').' '.$this->validated('last_name'));
    }

    /**
     * The permission list to store for the user just added (saved with
     * their role, camps and staff record): null when what was ticked comes
     * to what their role gives, or for a super admin, who has everything;
     * otherwise the ticks, within what the signed-in user may give.
     *
     * @return list<string>|null
     */
    public function permissionsFor(User $user): ?array
    {
        if ($this->validated('permissions') === null || $user->hasFullAccess()) {
            return null;
        }

        $chosen = $this->withinGivable($this->validated('permissions'), $user->defaultPermissions());

        // Compared as they take effect, so pages switched off or about the whole company make no difference.
        $user->permissions = null;
        $roleKeys = $user->permissionKeys();
        $user->permissions = $chosen;
        $chosenKeys = $user->permissionKeys();
        $user->permissions = null;

        return array_diff($roleKeys, $chosenKeys) === [] && array_diff($chosenKeys, $roleKeys) === [] ? null : $chosen;
    }

    /**
     * What was ticked of what the signed-in user may give, with whatever
     * else the user already had (`$current`) kept as it was, pages the
     * company has switched off included, so no one takes away what they
     * could not give.
     *
     * @param  list<string>  $ticked
     * @param  list<string>  $current
     * @return list<string>
     */
    protected function withinGivable(array $ticked, array $current): array
    {
        $givable = $this->user()->permissionKeys();

        return array_values(array_intersect(User::allPermissions(), [
            ...array_intersect($ticked, $givable),
            ...array_diff($current, $givable),
        ]));
    }

    /**
     * The camps an area manager or camp boss looks after: some of the
     * company's properties, up to the role's limit when it has one.
     *
     * @return array<string, array<mixed>>
     */
    protected function campRules(): array
    {
        $limit = UserRole::CAMP_ROLES[$this->input('role')] ?? null;

        return [
            'property_ids' => [Rule::requiredIf($this->givesCamps()), 'array', ...($limit === null ? [] : ["max:{$limit}"])],
            'property_ids.*' => ['integer', 'distinct', $this->existsInCompany('properties')],
        ];
    }

    /**
     * Whether the chosen role sees only the camps given with it.
     */
    public function givesCamps(): bool
    {
        return array_key_exists((string) $this->input('role'), UserRole::CAMP_ROLES);
    }

    /**
     * The camps to give the user: none unless their role is limited to some.
     *
     * @return list<int>
     */
    public function campIds(): array
    {
        return $this->givesCamps() ? array_map('intval', $this->validated('property_ids', [])) : [];
    }

    /**
     * A role the signed-in user may give (see User::canGiveRole()), or the
     * one the user being changed already has.
     */
    protected function givableRole(?string $currentRole = null): Closure
    {
        return function (string $attribute, mixed $role, Closure $fail) use ($currentRole) {
            if (is_string($role) && $role !== $currentRole && ! $this->user()->canGiveRole($role)) {
                $fail($role === UserRole::SUPER_ADMIN
                    ? 'Only a super admin can make someone a super admin.'
                    : 'This role can do things you cannot, so only someone who can do them may give it.');
            }
        };
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'email.unique' => 'This email already has an account.',
            'password.required' => 'Choose the password they will sign in with.',
            'property_ids.required' => 'Choose the properties they look after.',
        ];
    }
}
