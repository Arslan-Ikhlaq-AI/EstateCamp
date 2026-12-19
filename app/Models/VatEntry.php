<?php

namespace App\Models;

use App\Models\Concerns\LimitedToCamps;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

/**
 * The VAT within one payment, or within one year of a contract, short-term
 * rental or head lease. VAT that came in (`in`) was collected from clients
 * and others; VAT that went out (`out`) was paid to a landlord.
 *
 * `amount` is the VAT and `base_amount` the money it is worked out on. It
 * is received or paid on `settled_on`, and is still to come while that is
 * null. `counts_on` is the day lists and filters place it on: the day it
 * settled, or until then the day its year begins. Entries follow the
 * record they come from (see HasVat), and one of a cancelled or draft
 * record is kept without counting (`is_counted`).
 */
#[Fillable(['year_number', 'period_start', 'period_end', 'basis', 'rate', 'base_amount', 'amount', 'settled_on'])]
class VatEntry extends Model
{
    use LimitedToCamps;

    public const DIRECTIONS = ['in', 'out'];

    /**
     * How the amount was given: a percentage of the money, an exact amount,
     * or VAT charged on top of the rent, as on shops.
     */
    public const BASES = ['percentage', 'amount', 'on_top'];

    /**
     * The records VAT comes from, by morph name.
     */
    public const KINDS = [
        'contract' => Contract::class,
        'room_rental' => RoomRental::class,
        'property_income' => PropertyIncome::class,
        'extra_income' => ExtraIncome::class,
        'commission' => Commission::class,
        'head_lease' => HeadLease::class,
    ];

    /**
     * The kinds with an entry a year, each settled on a day of its own. The
     * others settle with the money they are part of.
     */
    public const YEARLY_KINDS = ['contract', 'room_rental', 'head_lease'];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'year_number' => 'integer',
            'period_start' => 'date',
            'period_end' => 'date',
            'rate' => 'decimal:2',
            'base_amount' => 'decimal:2',
            'amount' => 'decimal:2',
            'settled_on' => 'date',
            'counts_on' => 'date',
            'is_counted' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        static::saving(function (VatEntry $entry): void {
            $entry->counts_on = $entry->settled_on ?? $entry->period_start;
        });
    }

    /**
     * Entries with VAT that counts: not those of drafts and cancelled
     * records, nor years without VAT.
     *
     * @param  Builder<VatEntry>  $query
     */
    #[Scope]
    protected function counted(Builder $query): void
    {
        $query->where('vat_entries.is_counted', true)->where('vat_entries.amount', '>', 0);
    }

    /**
     * Camp staff can save an agreement that spans camps, so the entry
     * follows its record, which has already been checked.
     *
     * @param  list<int>  $propertyIds
     */
    public function isAtCamps(array $propertyIds): bool
    {
        return true;
    }

    public function isYearly(): bool
    {
        return in_array($this->source_type, self::YEARLY_KINDS, true);
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * @return BelongsTo<Property, $this>
     */
    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }

    /**
     * The contract, rental, lease, income or commission the VAT is part of.
     *
     * @return MorphTo<Model, $this>
     */
    public function source(): MorphTo
    {
        return $this->morphTo();
    }
}
