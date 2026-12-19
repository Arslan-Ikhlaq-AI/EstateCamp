<?php

namespace App\Models\Concerns;

use App\Models\User;
use App\Models\VatEntry;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Validation\ValidationException;

/**
 * Money with VAT in it, when the user says so: a percentage of the money or
 * an exact amount, kept in VatEntry rows. The VAT is part of the money, so
 * what is owed and paid never changes because of it. An agreement has an
 * entry for each of its years, each settled on its own day; a single
 * income or commission has one, settled when its money is.
 *
 * The model says what its VAT is worked out on (vatYears()). Entries follow
 * the record each time it is saved; refreshVat() does it for changes
 * elsewhere, such as a new year beginning.
 */
trait HasVat
{
    public static function bootHasVat(): void
    {
        static::saved(fn (self $record) => $record->refreshVat());
        static::deleted(fn (self $record) => $record->vatEntries()->delete());
    }

    /**
     * The years the money covers, in order, each with the money VAT is a
     * percentage of (`base`) and the VAT already charged on top of it
     * (`on_top`). A single payment is one year of one day, with the day its
     * money came as `settled_on`, or null while it is awaited.
     *
     * @return list<array{start: CarbonImmutable, end: CarbonImmutable, base: float, on_top?: float, settled_on?: ?CarbonImmutable}>
     */
    abstract protected function vatYears(): array;

    /**
     * Whether the record's VAT counts: not while it is a draft or cancelled.
     */
    abstract protected function vatCounts(): bool;

    /**
     * Whether the VAT is received or paid out.
     */
    protected function vatDirection(): string
    {
        return 'in';
    }

    /**
     * The property the VAT is listed under.
     */
    protected function vatPropertyId(): ?int
    {
        return $this->property_id;
    }

    /**
     * Save the VAT as the form left it: none, a percentage of each year's
     * money, an amount for each year, or the VAT charged on top. Without a
     * choice (`basis` null) the saved VAT stays and follows the record.
     * `field` names the form's field for a year's amount, with `*` for its place.
     *
     * @param  array{basis: ?string, rate?: mixed, years?: list<array{amount?: mixed, settled_on?: mixed}>, field?: string}  $terms
     *
     * @throws ValidationException When a year's VAT is more than its money.
     */
    public function syncVat(array $terms, ?User $by = null): void
    {
        $basis = $terms['basis'] ?? null;

        if ($basis === null) {
            $this->refreshVat();

            return;
        }

        if ($basis === 'none') {
            $this->vatEntries()->delete();

            return;
        }

        $entries = $this->vatEntries()->get()->keyBy('year_number');
        $years = $this->vatYears();
        $rate = $basis === 'percentage' ? round((float) ($terms['rate'] ?? 0), 2) : null;

        foreach ($years as $index => $year) {
            $given = $terms['years'][$index] ?? [];
            $amount = $this->vatAmount($basis, $rate, $year, (float) ($given['amount'] ?? 0));

            if ($amount > $year['base'] + 0.005) {
                $money = number_format($year['base'], 2);

                throw ValidationException::withMessages([str_replace('*', (string) $index, $terms['field'] ?? 'vat_years.*.amount') => "The VAT cannot be more than the {$money} it is part of."]);
            }

            $settledOn = array_key_exists('settled_on', $year) ? $year['settled_on'] : ($given['settled_on'] ?? null);

            $this->saveVatYear($entries->get($index + 1) ?? new VatEntry, $index + 1, $year, $basis, $rate, $amount, $settledOn, $by);
        }

        $this->dropVatBeyond(count($years));
    }

    /**
     * Keep the saved VAT in step with the record: its years, what a
     * percentage comes to, and whether it counts. A year already received
     * or paid keeps its amount. A year that has begun since takes the
     * terms of the one before.
     */
    public function refreshVat(): void
    {
        $entries = $this->vatEntries()->orderBy('year_number')->get()->keyBy('year_number');
        $last = $entries->last();

        if ($last === null) {
            return;
        }

        $years = $this->vatYears();

        foreach ($years as $index => $year) {
            $entry = $entries->get($index + 1);
            $followsMoney = array_key_exists('settled_on', $year);
            $isKept = $entry?->settled_on !== null && ! $followsMoney;
            $rate = $last->rate === null ? null : (float) $last->rate;

            $this->saveVatYear(
                $entry ?? new VatEntry,
                $index + 1,
                $isKept ? [...$year, 'base' => (float) $entry->base_amount] : $year,
                $last->basis,
                $rate,
                $isKept ? (float) $entry->amount : min($this->vatAmount($last->basis, $rate, $year, (float) ($entry ?? $last)->amount), $year['base']),
                $followsMoney ? $year['settled_on'] : $entry?->settled_on,
            );
        }

        $this->dropVatBeyond(count($years));
        $this->vatEntries()->update(['is_counted' => $this->vatCounts()]);
    }

    /**
     * Start this agreement's VAT on the terms of the one it renews, with
     * nothing received or paid yet.
     */
    public function carryVatFrom(self $previous): void
    {
        $last = $previous->vatEntries()->orderByDesc('year_number')->first();

        if ($last === null) {
            return;
        }

        $this->syncVat([
            'basis' => $last->basis,
            'rate' => $last->rate,
            'years' => array_map(fn (array $year) => ['amount' => min((float) $last->amount, $year['base'])], $this->vatYears()),
        ]);
    }

    /**
     * The VAT as the forms and pages show it, or null when there is none.
     *
     * @return array{basis: string, rate: ?float, total: float, years: list<array{id: int, year: int, start: string, end: string, base: float, amount: float, settledOn: ?string}>}|null
     */
    public function vatDetails(): ?array
    {
        $entries = $this->vatEntries()->orderBy('year_number')->get();
        $last = $entries->last();

        return $last === null ? null : [
            'basis' => $last->basis,
            'rate' => $last->rate === null ? null : (float) $last->rate,
            'total' => round((float) $entries->sum('amount'), 2),
            'years' => $entries->map(fn (VatEntry $entry) => [
                'id' => $entry->id,
                'year' => $entry->year_number,
                'start' => $entry->period_start->toDateString(),
                'end' => $entry->period_end->toDateString(),
                'base' => (float) $entry->base_amount,
                'amount' => (float) $entry->amount,
                'settledOn' => $entry->settled_on?->toDateString(),
            ])->values()->all(),
        ];
    }

    /**
     * The VAT's terms for a renewal's form, with nothing received or paid yet.
     *
     * @return array<string, mixed>|null
     */
    public function vatToCarry(): ?array
    {
        $details = $this->vatDetails();

        return $details === null ? null : [
            ...$details,
            'years' => array_map(fn (array $year) => ['amount' => $year['amount'], 'settledOn' => null], $details['years']),
        ];
    }

    /**
     * Read from every camp, as the record has already been checked.
     *
     * @return MorphMany<VatEntry, $this>
     */
    public function vatEntries(): MorphMany
    {
        return $this->morphMany(VatEntry::class, 'source')->withoutGlobalScope('camps');
    }

    /**
     * @param  array{base: float, on_top?: float}  $year
     */
    private function vatAmount(string $basis, ?float $rate, array $year, float $given): float
    {
        return round(match ($basis) {
            'percentage' => $year['base'] * $rate / 100,
            'on_top' => $year['on_top'] ?? 0.0,
            default => $given,
        }, 2);
    }

    /**
     * @param  array{start: CarbonImmutable, end: CarbonImmutable, base: float}  $year
     */
    private function saveVatYear(VatEntry $entry, int $number, array $year, string $basis, ?float $rate, float $amount, mixed $settledOn, ?User $by = null): void
    {
        if (! $entry->exists) {
            $entry->forceFill([
                'company_id' => $this->company_id,
                'source_type' => $this->getMorphClass(),
                'source_id' => $this->getKey(),
                'created_by' => $by?->id,
            ]);
        }

        $entry->fill([
            'year_number' => $number,
            'period_start' => $year['start'],
            'period_end' => $year['end'],
            'basis' => $basis,
            'rate' => $rate,
            'base_amount' => $year['base'],
            'amount' => $amount,
            'settled_on' => $settledOn,
        ])->forceFill([
            'direction' => $this->vatDirection(),
            'property_id' => $this->vatPropertyId(),
            'is_counted' => $this->vatCounts(),
        ])->save();
    }

    /**
     * Drop the years the record no longer has, keeping those whose VAT was
     * already received or paid.
     */
    private function dropVatBeyond(int $count): void
    {
        $this->vatEntries()->where('year_number', '>', $count)->whereNull('settled_on')->delete();
    }
}
