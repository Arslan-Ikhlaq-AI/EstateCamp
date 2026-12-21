<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * Which AI ECScout runs on for every company, and how many questions a
 * company may ask a day and a month, as the platform admin chose on the AI settings
 * page. There is one row at most; what it leaves empty is as .env says. The
 * AIs' keys are never here, only in .env.
 */
#[Fillable(['provider', 'model', 'backup_provider', 'daily_questions', 'monthly_questions', 'updated_by'])]
class AssistantSetting extends Model
{
    /**
     * The backup chosen when there is to be none, whatever .env says.
     */
    public const NO_BACKUP = 'none';

    public static function current(): self
    {
        return self::query()->firstOrNew();
    }

    public function mainProvider(): string
    {
        return $this->provider ?? config('ai.default');
    }

    public function mainModel(): ?string
    {
        return $this->model ?? self::defaultModel($this->mainProvider());
    }

    /**
     * The AI that answers when the main one is busy or out of credit, or null for none.
     */
    public function backupProvider(): ?string
    {
        $backup = $this->backup_provider ?? config('assistant.backup_provider');

        return $backup === self::NO_BACKUP || $backup === $this->mainProvider() ? null : $backup;
    }

    public function questionsPerDay(): int
    {
        return $this->daily_questions ?? config('assistant.daily_questions');
    }

    public function questionsPerMonth(): int
    {
        return $this->monthly_questions ?? config('assistant.monthly_questions');
    }

    /**
     * The AIs to ask in turn, each with its model. A backup without a key is left out.
     *
     * @return array<string, string|null>
     */
    public function providers(): array
    {
        $backup = $this->backupProvider();

        return [
            $this->mainProvider() => $this->mainModel(),
            ...($backup !== null && self::hasKey($backup) ? [$backup => self::defaultModel($backup)] : []),
        ];
    }

    /**
     * Whether `$provider`'s key is in .env.
     */
    public static function hasKey(string $provider): bool
    {
        return filled(config("ai.providers.{$provider}.key"));
    }

    /**
     * The model `$provider` uses unless another is chosen.
     */
    public static function defaultModel(string $provider): ?string
    {
        return config("ai.providers.{$provider}.models.text.default");
    }

    /**
     * The models of `$provider` to choose from, its default first.
     *
     * @return list<string>
     */
    public static function modelsOf(string $provider): array
    {
        return collect([self::defaultModel($provider), ...config("assistant.providers.{$provider}.models", [])])->filter()->unique()->values()->all();
    }
}
