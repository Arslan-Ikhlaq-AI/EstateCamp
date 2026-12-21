<?php

namespace App\Http\Requests\Admin;

use App\Models\AssistantSetting;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * The AI the platform admin chooses for ECScout, its backup, and how many
 * questions each company may ask a day and a month. An AI whose key is not
 * in .env cannot be chosen.
 */
class AssistantSettingsRequest extends FormRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $ready = array_values(array_filter(array_keys(config('assistant.providers')), AssistantSetting::hasKey(...)));

        return [
            'provider' => ['required', 'string', Rule::in($ready)],
            'model' => ['required', 'string', Rule::in(AssistantSetting::modelsOf((string) $this->input('provider')))],
            'backup_provider' => ['nullable', 'string', 'different:provider', Rule::in($ready)],
            'daily_questions' => ['required', 'integer', 'between:0,1000000'],
            'monthly_questions' => ['required', 'integer', 'between:0,1000000'],
            'companies' => ['array'],
            'companies.*.id' => ['required', 'integer', 'distinct', Rule::exists('companies', 'id')],
            'companies.*.daily_limit' => ['nullable', 'integer', 'between:0,1000000'],
            'companies.*.limit' => ['nullable', 'integer', 'between:0,1000000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'provider.in' => 'Put this AI’s key in the .env file first.',
            'backup_provider.in' => 'Put this AI’s key in the .env file first.',
            'backup_provider.different' => 'Choose a different AI as the backup.',
            'model.in' => 'Choose one of this AI’s models.',
        ];
    }
}
