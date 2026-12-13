<?php

namespace App\Http\Requests\Concerns;

use App\Models\HeadLease;
use Carbon\CarbonImmutable;
use Illuminate\Validation\Rule;

/**
 * The free months a landlord gives on a lease (a grace period), sent with
 * it: how many, and whether they come before the contract starts or after
 * it ends. None leaves the lease holding the property for its contract dates.
 */
trait ValidatesRentFreeMonths
{
    /**
     * An empty count is no free months, which fall nowhere.
     */
    protected function normalizeRentFree(): void
    {
        $months = (int) $this->input('rent_free_months');

        $this->merge([
            'rent_free_months' => $months,
            'rent_free_at' => $months > 0 ? $this->input('rent_free_at') : null,
        ]);
    }

    /**
     * @return array<string, array<mixed>>
     */
    protected function rentFreeRules(): array
    {
        return [
            'rent_free_months' => ['nullable', 'integer', 'between:0,'.HeadLease::MAX_RENT_FREE_MONTHS],
            'rent_free_at' => ['nullable', Rule::requiredIf(fn () => (int) $this->input('rent_free_months') > 0), Rule::in(HeadLease::RENT_FREE_AT)],
        ];
    }

    /**
     * @return array<string, string>
     */
    protected function rentFreeAttributes(): array
    {
        return [
            'rent_free_months' => 'free months',
            'rent_free_at' => 'when the free months are',
        ];
    }

    /**
     * The whole time the lease entered holds the property, free months
     * included, from the contract dates in `$startField` and `$endField`.
     *
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}
     */
    protected function possessionFromInput(string $startField, string $endField): array
    {
        return HeadLease::possessionBetween(
            $this->date($startField),
            $this->date($endField),
            (int) $this->input('rent_free_months'),
            $this->input('rent_free_at'),
        );
    }
}
