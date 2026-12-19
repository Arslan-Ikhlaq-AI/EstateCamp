<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;
use Laravel\Ai\Responses\AgentResponse;
use Laravel\Ai\Responses\StreamedAgentResponse;

/**
 * One question put to ECScout: it counts towards the company's monthly
 * limit, and keeps which AI answered and how much it read and wrote, which
 * is what it costs. The question itself is in the conversation.
 */
#[Fillable(['company_id', 'user_id', 'provider', 'model', 'input_tokens', 'output_tokens', 'status'])]
class AssistantQuestion extends Model
{
    public const STATUSES = ['asked', 'answered', 'failed'];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'input_tokens' => 'integer',
            'output_tokens' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * How many questions `$company` may ask in a month: its own limit, else everyone's.
     */
    public static function monthlyLimit(Company $company): int
    {
        return $company->assistant_monthly_questions ?? AssistantSetting::current()->questionsPerMonth();
    }

    /**
     * How many questions `$company` asked this month. A question the AI
     * failed to answer does not count.
     */
    public static function askedThisMonth(Company $company): int
    {
        return self::query()
            ->where('company_id', $company->id)
            ->where('status', '!=', 'failed')
            ->where('created_at', '>=', $company->localNow()->startOfMonth()->utc())
            ->count();
    }

    /**
     * How many more questions `$company` may ask this month.
     */
    public static function leftThisMonth(Company $company): int
    {
        return max(0, self::monthlyLimit($company) - self::askedThisMonth($company));
    }

    /**
     * Count a question `$user` is about to ask.
     *
     * @throws ValidationException When they ask too fast or the company has none left this month.
     */
    public static function ask(User $user): self
    {
        $company = Company::findOrFail($user->company_id);

        if (! RateLimiter::attempt("assistant:{$user->id}", config('assistant.questions_per_minute'), fn () => true)) {
            throw ValidationException::withMessages(['question' => 'You are asking very quickly. Wait a minute and try again.']);
        }

        if (self::leftThisMonth($company) === 0) {
            throw ValidationException::withMessages(['question' => 'Your company has used all its questions for this month.']);
        }

        return self::create(['company_id' => $company->id, 'user_id' => $user->id, 'status' => 'asked']);
    }

    /**
     * Note which AI answered and how much it read and wrote.
     */
    public function answered(AgentResponse|StreamedAgentResponse $response): void
    {
        $this->update([
            'provider' => $response->meta->provider,
            'model' => $response->meta->model,
            'input_tokens' => $response->usage->inputTokens,
            'output_tokens' => $response->usage->outputTokens,
            'status' => 'answered',
        ]);
    }

    /**
     * Note that no answer came, so the question is not counted.
     */
    public function failed(): void
    {
        $this->update(['status' => 'failed']);
    }
}
