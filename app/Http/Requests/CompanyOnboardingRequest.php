<?php

namespace App\Http\Requests;

use App\Http\Controllers\OnboardingEmailCodeController;
use App\Models\Company;
use App\Models\User;
use App\Models\UserRole;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

/**
 * Signing a new company up: who it is (with its logo and regional settings), and
 * the people who will use it, starting with the super admin. The form validates one step
 * at a time through Precognition, so each step's rules are checked before
 * the next one opens. The super admin chooses a password; a staff member left
 * without one is given a generated password.
 */
class CompanyOnboardingRequest extends FormRequest
{
    /**
     * The most staff members that can be added while signing up; more can be added later.
     */
    public const MAX_TEAM = 10;

    public function authorize(): bool
    {
        return true;
    }

    /**
     * Codes are stored in capitals, email addresses in lower case, and a website typed without its scheme is taken to be https.
     */
    protected function prepareForValidation(): void
    {
        $text = fn (string $key): ?string => filled($this->input($key)) ? trim((string) $this->input($key)) : null;
        $website = $text('website');
        $team = is_array($this->input('team')) ? $this->input('team') : [];

        $this->merge([
            'email' => Str::lower((string) $text('email')),
            // Answered by the server alone, whatever the form sends.
            'email_verified' => OnboardingEmailCodeController::isVerified($this, (string) $text('email')),
            'admin_email' => Str::lower((string) $text('admin_email')),
            'country_code' => strtoupper((string) $text('country_code')),
            'default_currency' => strtoupper((string) $text('default_currency')),
            'website' => $website && ! Str::startsWith(Str::lower($website), ['http://', 'https://']) ? "https://{$website}" : $website,
            'team' => array_map(fn ($member) => is_array($member) ? [...$member, 'email' => Str::lower(trim((string) ($member['email'] ?? '')))] : $member, $team),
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
            // The plan, which sets how many users there can be.
            'plan' => ['required', 'string', Rule::in(array_keys(config('plans.plans')))],
            'billing_cycle' => ['required', Rule::in(Company::BILLING_CYCLES)],

            // The company.
            'name' => ['required', 'string', 'max:255'],
            // No SVG: the form is public, and an SVG can carry script that would run on this domain.
            'logo' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048', 'dimensions:min_width=64,min_height=64'],
            'legal_name' => ['nullable', 'string', 'max:255'],
            'trade_license_number' => ['nullable', 'string', 'max:100'],
            'expiry_date' => ['nullable', 'date'],
            'tax_registration_number' => ['nullable', 'string', 'max:50', 'regex:'.Company::TAX_NUMBER_PATTERN, Rule::unique(Company::class)->withoutTrashed()],
            'email' => ['required', 'email', 'max:255'],
            'email_verified' => config('onboarding.require_email_code') ? ['accepted'] : [],
            'phone' => ['required', 'string', 'max:40', 'regex:/^\+?[0-9\s\-().]{6,}$/'],
            'website' => ['nullable', 'url', 'max:2048'],
            'country_code' => ['required', 'string', 'size:2', 'alpha'],
            'city' => ['nullable', 'string', 'max:100'],
            'address_line_1' => ['nullable', 'string', 'max:255'],
            'default_currency' => ['required', 'string', 'size:3', 'alpha'],
            'timezone' => ['required', 'timezone:all'],

            // The super admin, then everyone else.
            'admin_name' => ['required', 'string', 'max:255'],
            'admin_email' => ['required', 'email', 'max:255', Rule::unique(User::class, 'email')],
            'admin_password' => ['required', 'string', Password::defaults()],
            // Checked on its own field, so the password is not reported as unconfirmed before the second box is filled in.
            'admin_password_confirmation' => ['required', 'same:admin_password'],
            'team' => ['array', 'max:'.$this->maxTeam()],
            'team.*.name' => ['required', 'string', 'max:255'],
            'team.*.email' => ['required', 'email', 'max:255', 'distinct:ignore_case', 'different:admin_email', Rule::unique(User::class, 'email')],
            'team.*.role' => ['required', Rule::in(array_keys(UserRole::BUILT_IN))],
            'team.*.password' => ['nullable', 'string', Password::defaults()],

            'terms' => ['accepted'],
            // The version the form showed, so a sign-up never records terms the person did not see.
            'terms_version' => ['required', Rule::in([Company::TERMS_VERSION])],
            // Left empty by people; bots that fill every field are turned away.
            'fax' => ['prohibited'],
        ];
    }

    /**
     * How many staff members can be added now: the plan's users, less the super admin.
     */
    private function maxTeam(): int
    {
        $plan = $this->input('plan');
        $users = is_string($plan) ? config('plans.plans')[$plan]['users'] ?? null : null;

        return $users === null ? self::MAX_TEAM : min(self::MAX_TEAM, $users - 1);
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'logo.required' => 'Upload your company logo.',
            'logo.image' => 'Upload the logo as a PNG, JPG or WEBP image.',
            'logo.mimes' => 'Upload the logo as a PNG, JPG or WEBP image.',
            'logo.max' => 'The logo must be 2 MB or smaller.',
            'logo.dimensions' => 'The logo must be at least 64 × 64 pixels.',
            'phone.regex' => 'Enter the phone number with its country code, using digits, spaces and an optional leading +.',
            'tax_registration_number.regex' => 'Enter the tax number as it appears on your registration, using letters, digits, spaces, dots, slashes or hyphens.',
            'tax_registration_number.unique' => 'A company with this tax registration number is already registered.',
            'email_verified.accepted' => 'Verify your company email with the code we send to it.',
            'admin_email.unique' => 'This email already has an EstateCamp account. Use another email, or sign in instead.',
            'team.*.email.unique' => 'This email already has an EstateCamp account.',
            'team.*.email.distinct' => 'This email is used for more than one person.',
            'team.*.email.different' => 'This is the super admin’s email. Use a different one.',
            'admin_password_confirmation.same' => 'The passwords do not match.',
            'team.max' => $this->maxTeam() < self::MAX_TEAM
                ? 'This plan is for '.($this->maxTeam() + 1).' users, so you can add :max staff members beside the super admin. Remove some, or choose a bigger plan.'
                : 'You can add up to :max staff members now, and more once your workspace is live.',
            'terms.accepted' => 'Please accept the Terms of Service to launch your workspace.',
            'terms_version.required' => 'These terms have been updated since you opened this page. Reload the page to read and accept the latest version.',
            'terms_version.in' => 'These terms have been updated since you opened this page. Reload the page to read and accept the latest version.',
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'name' => 'company name',
            'logo' => 'company logo',
            'email' => 'company email',
            'phone' => 'company phone',
            'expiry_date' => 'registration expiry date',
            'tax_registration_number' => 'tax registration number',
            'country_code' => 'country',
            'default_currency' => 'currency',
            'timezone' => 'time zone',
            'admin_name' => 'full name',
            'admin_email' => 'work email',
            'admin_password' => 'password',
            'admin_password_confirmation' => 'password confirmation',
            'team.*.name' => 'name',
            'team.*.email' => 'email',
            'team.*.role' => 'role',
            'team.*.password' => 'password',
        ];
    }

    /**
     * Send a failed sign-up back with its errors but none of its input. The
     * form keeps its own answers, and flashing them would store the
     * passwords in the session (`team.*.password` cannot be left out of the
     * framework's flash by name). Precognition checks still answer in JSON.
     *
     * @throws ValidationException
     */
    protected function failedValidation(Validator $validator): void
    {
        if ($this->isPrecognitive() || $this->expectsJson()) {
            parent::failedValidation($validator);
        }

        throw new ValidationException($validator, redirect($this->getRedirectUrl())->withErrors($validator->errors(), $this->errorBag));
    }
}
