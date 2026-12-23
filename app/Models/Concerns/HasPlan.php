<?php

namespace App\Models\Concerns;

use App\Models\User;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * The plan a company is on (see config/plans.php) and keeping it to its
 * limits: how many rooms, shops and apartments it may have, and how many
 * people may manage them, and until which day it is paid for. The limits are the company's own, so the platform
 * admin can change them for one company; a null one is no limit.
 */
trait HasPlan
{
    public const BILLING_CYCLES = ['monthly', 'yearly'];

    /**
     * What the sign-in page says to the people of a company whose plan is over.
     */
    public const PLAN_EXPIRED = 'Your plan has expired. Please contact the EstateCamp admin.';

    /**
     * Every plan with what it costs now, in whole dirhams rounded down, as
     * the sign-up and the platform's company page show them.
     *
     * @return list<array{key: string, name: string, units: ?int, users: ?int, aiQuestions: int, teamChat: bool, pagesOff: list<string>, monthly: array{full: int, now: int}, yearly: array{full: int, now: int, perMonth: int}}>
     */
    public static function plans(): array
    {
        $offer = self::planOffer();

        return collect(config('plans.plans'))->map(function (array $plan, string $key) use ($offer): array {
            $monthly = $plan['monthly'];
            $yearly = $offer ? intdiv($monthly * 12 * (100 - $offer['yearlyOff']), 100) : $monthly * config('plans.yearly_months');

            return [
                'key' => $key,
                'name' => $plan['name'],
                'units' => $plan['units'],
                'users' => $plan['users'],
                'aiQuestions' => $plan['ai_questions'],
                'teamChat' => $plan['team_chat'],
                'pagesOff' => $plan['pages_off'],
                'monthly' => ['full' => $monthly, 'now' => $offer ? intdiv($monthly * (100 - $offer['monthlyOff']), 100) : $monthly],
                // Rounded up, so twelve months are never less than the year costs.
                'yearly' => ['full' => $monthly * 12, 'now' => $yearly, 'perMonth' => (int) ceil($yearly / 12)],
            ];
        })->values()->all();
    }

    /**
     * The offer while it runs, or null once its last day is over.
     *
     * @return array{monthlyOff: int, yearlyOff: int, endsOn: string}|null
     */
    public static function planOffer(): ?array
    {
        $offer = config('plans.offer');

        if ($offer === null || CarbonImmutable::now(config('plans.timezone'))->toDateString() > $offer['last_day']) {
            return null;
        }

        return ['monthlyOff' => $offer['monthly_off'], 'yearlyOff' => $offer['yearly_off'], 'endsOn' => $offer['last_day']];
    }

    /**
     * Whether the last day paid for is over where the company works, which
     * nobody but a platform admin can sign in after.
     */
    public function planHasExpired(): bool
    {
        return $this->plan_ends_on !== null && $this->localNow()->toDateString() > $this->plan_ends_on->toDateString();
    }

    /**
     * The new last day if the company paid for another month, or another
     * year: counted on from the last day it has, or from today when that is
     * over or there is none.
     *
     * @return array{monthly: string, yearly: string}
     */
    public function planRenewals(): array
    {
        $start = $this->plan_ends_on === null || $this->planHasExpired()
            ? $this->localNow()
            : $this->plan_ends_on->addDay();

        return collect(self::BILLING_CYCLES)->mapWithKeys(fn (string $cycle) => [$cycle => self::lastDayFrom($start, $cycle)])->all();
    }

    private static function lastDayFrom(CarbonImmutable $start, string $billingCycle): string
    {
        $next = $billingCycle === 'yearly' ? $start->addYearNoOverflow() : $start->addMonthNoOverflow();

        return $next->subDay()->toDateString();
    }

    /**
     * Put the company on `$plan` from today, with its free months first and
     * then a month or a year at today's price, and the plan's limits and
     * pages as its own.
     */
    public function startPlan(string $plan, string $billingCycle): void
    {
        $chosen = collect(self::plans())->firstWhere('key', $plan);
        $today = $this->localNow();
        $freeMonths = (int) config('plans.free_months');
        $freeUntil = $freeMonths > 0 ? $today->addMonthsNoOverflow($freeMonths)->subDay() : null;

        $this->forceFill([
            'plan' => $plan,
            'billing_cycle' => $billingCycle,
            'plan_price' => $chosen[$billingCycle]['now'],
            'plan_free_until' => $freeUntil?->toDateString(),
            'plan_ends_on' => self::lastDayFrom($freeUntil?->addDay() ?? $today, $billingCycle),
            'unit_limit' => $chosen['units'],
            'user_limit' => $chosen['users'],
            'has_team_chat' => $chosen['teamChat'],
            'disabled_features' => $chosen['pagesOff'] ?: null,
            'assistant_daily_questions' => $chosen['aiQuestions'],
            'assistant_monthly_questions' => self::monthlyQuestions($chosen['aiQuestions']),
        ])->save();
    }

    /**
     * The questions of a month that let a day's be asked every day, so the
     * monthly limit never stops a company before its daily one.
     */
    public static function monthlyQuestions(?int $daily): ?int
    {
        return $daily === null ? null : $daily * 31;
    }

    /**
     * Whether today is still in the free months the plan started with.
     */
    public function isInFreeMonth(): bool
    {
        return $this->plan_free_until !== null && $this->localNow()->toDateString() <= $this->plan_free_until->toDateString();
    }

    public function planName(): ?string
    {
        return $this->plan === null ? null : config("plans.plans.{$this->plan}.name", $this->plan);
    }

    /**
     * How many rooms, shops and apartments the company has, at every camp,
     * whoever is asking.
     */
    public function unitCount(): int
    {
        return collect(['rooms', 'shops', 'apartments'])
            ->sum(fn (string $table): int => DB::table($table)->where('company_id', $this->id)->whereNull('deleted_at')->count());
    }

    /**
     * How many people manage the company's work: everyone who can sign in,
     * but staff who only see their own pages (see User::canUseApp()).
     */
    public function managerCount(): int
    {
        return User::query()
            ->where('company_id', $this->id)
            ->where('is_active', true)
            ->where(fn (Builder $query) => $query
                ->whereNotNull('user_role_id')
                ->orWhereDoesntHave('staffMember', fn (Builder $staff) => $staff->withoutGlobalScopes())
                ->orWhereHas('staffMember', fn (Builder $staff) => $staff->withoutGlobalScopes()->where('app_access', true)))
            ->count();
    }

    /**
     * How many rooms, shops and apartments the company has of those it may
     * have, or null when it may have any number.
     *
     * @return array{used: int, limit: int}|null
     */
    public function unitAllowance(): ?array
    {
        return $this->unit_limit === null ? null : ['used' => $this->unitCount(), 'limit' => $this->unit_limit];
    }

    /**
     * How many users the company has of those it may have, or null when it
     * may have any number.
     *
     * @return array{used: int, limit: int}|null
     */
    public function userAllowance(): ?array
    {
        return $this->user_limit === null ? null : ['used' => $this->managerCount(), 'limit' => $this->user_limit];
    }

    /**
     * Make `$change` in one go, and undo it when it takes the company past
     * its plan. A company already past it, whose limit was lowered, can
     * still change what it has, but not add more. Everything that adds
     * rooms, shops, apartments or users goes through here.
     *
     * @template TResult
     *
     * @param  Closure(): TResult  $change
     * @return TResult
     *
     * @throws ValidationException
     */
    public function withinPlan(Closure $change): mixed
    {
        return DB::transaction(function () use ($change): mixed {
            // Held until the change is saved, so two people adding at once cannot both take the last place.
            $company = self::query()->withTrashed()->whereKey($this->id)->lockForUpdate()->firstOrFail();
            $units = $company->unitAllowance();
            $users = $company->userAllowance();

            $result = $change();

            $this->ensureWithin('unit_limit', $units, $units ? $company->unitCount() : 0, 'rooms, shops and apartments');
            $this->ensureWithin('user_limit', $users, $users ? $company->managerCount() : 0, 'users');

            return $result;
        });
    }

    /**
     * @param  array{used: int, limit: int}|null  $before
     *
     * @throws ValidationException When there are more than before, and more than allowed.
     */
    private function ensureWithin(string $field, ?array $before, int $now, string $what): void
    {
        if ($before === null || $now <= $before['limit'] || $now <= $before['used']) {
            return;
        }

        $added = number_format($now - $before['used']);

        throw ValidationException::withMessages([$field => sprintf(
            'Nothing was saved: your plan allows %s %s. You have %s, and this adds %s. Contact EstateCamp to move to a bigger plan.',
            number_format($before['limit']),
            $what,
            number_format($before['used']),
            $added,
        )]);
    }
}
