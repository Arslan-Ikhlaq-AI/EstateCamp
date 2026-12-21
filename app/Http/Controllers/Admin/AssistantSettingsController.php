<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\AssistantSettingsRequest;
use App\Models\AssistantQuestion;
use App\Models\AssistantSetting;
use App\Models\Company;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Throwable;

use function Laravel\Ai\agent;

/**
 * Which AI ECScout runs on, for every company at once, and how much each
 * company uses it. The AIs' keys are in .env and never shown here.
 */
class AssistantSettingsController extends Controller
{
    public function edit(): Response
    {
        $settings = AssistantSetting::current();

        return Inertia::render('Admin/AssistantSettings', [
            'settings' => [
                'provider' => $settings->mainProvider(),
                'model' => $settings->mainModel(),
                'backup_provider' => $settings->backupProvider(),
                'daily_questions' => $settings->questionsPerDay(),
                'monthly_questions' => $settings->questionsPerMonth(),
            ],
            'providers' => collect(config('assistant.providers'))->map(fn (array $provider, string $key) => [
                'key' => $key,
                'name' => $provider['name'],
                'keyName' => $provider['key_name'],
                'hasKey' => AssistantSetting::hasKey($key),
                'models' => AssistantSetting::modelsOf($key),
            ])->values(),
            'usage' => AssistantQuestion::query()
                ->where('status', 'answered')
                ->where('created_at', '>=', now()->startOfMonth())
                ->groupBy('provider', 'model')
                ->selectRaw('provider, model, count(*) as questions, sum(input_tokens) as input, sum(output_tokens) as output')
                ->orderByDesc('questions')
                ->get()
                ->map(fn (AssistantQuestion $row) => ['model' => $row->model, 'questions' => (int) $row->questions, 'input' => (int) $row->input, 'output' => (int) $row->output]),
            'companies' => Company::query()->orderBy('name')->get()->map(fn (Company $company): array => [
                ...$company->only(['id', 'name', 'slug', 'logo_url', 'email']),
                'hasAssistant' => $company->hasFeature('assistant'),
                'daily_limit' => $company->assistant_daily_questions,
                'askedToday' => AssistantQuestion::askedToday($company),
                'allowedToday' => AssistantQuestion::dailyLimit($company),
                'limit' => $company->assistant_monthly_questions,
                'asked' => AssistantQuestion::askedThisMonth($company),
                'allowed' => AssistantQuestion::monthlyLimit($company),
            ]),
        ]);
    }

    /**
     * Save the choices. A newly chosen AI is asked one word first, so a
     * wrong key or an AI without credit never reaches the companies.
     */
    public function update(AssistantSettingsRequest $request): RedirectResponse
    {
        $settings = AssistantSetting::current();
        $chosen = $request->safe()->only(['provider', 'model', 'backup_provider', 'daily_questions', 'monthly_questions']);

        if ($chosen['provider'] !== $settings->mainProvider() || $chosen['model'] !== $settings->mainModel()) {
            $this->ensureAnswers($chosen['provider'], $chosen['model'], 'provider');
        }

        if ($chosen['backup_provider'] !== null && $chosen['backup_provider'] !== $settings->backupProvider()) {
            $this->ensureAnswers($chosen['backup_provider'], AssistantSetting::defaultModel($chosen['backup_provider']), 'backup_provider');
        }

        DB::transaction(function () use ($request, $settings, $chosen): void {
            $settings->fill([...$chosen, 'backup_provider' => $chosen['backup_provider'] ?? AssistantSetting::NO_BACKUP, 'updated_by' => $request->user()->id])->save();

            foreach ($request->validated('companies', []) as $company) {
                Company::query()->whereKey($company['id'])->update([
                    'assistant_daily_questions' => $company['daily_limit'] ?? null,
                    'assistant_monthly_questions' => $company['limit'] ?? null,
                ]);
            }
        });

        return back()->with('success', 'The AI settings were saved.');
    }

    /**
     * @throws ValidationException When the AI does not answer.
     */
    private function ensureAnswers(string $provider, ?string $model, string $field): void
    {
        try {
            agent('Answer with one word.')->prompt('Say OK.', provider: $provider, model: $model, timeout: 30);
        } catch (Throwable $exception) {
            report($exception);

            $name = config("assistant.providers.{$provider}.name");

            throw ValidationException::withMessages([$field => "{$name} did not answer, so nothing was changed. Check its key and its credit, or try again in a minute."]);
        }
    }
}
