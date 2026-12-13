<?php

namespace App\Models;

use Database\Factories\UtilityMeterFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * An electricity or water meter of a property, entered on the property
 * form. Its bill is paid every month from the property's payments page,
 * where each meter has a row for each month, empty until the amount is
 * entered and paid. A paid bill is an expense (OtherPayment) naming the
 * meter and the month.
 */
#[Fillable(['kind', 'meter_number', 'account_number', 'provider', 'location'])]
class UtilityMeter extends Model
{
    /** @use HasFactory<UtilityMeterFactory> */
    use HasFactory;

    public const KINDS = ['electricity', 'water'];

    /**
     * The order meters are listed in: electricity first, then water, each
     * in the order they were added.
     *
     * @param  Builder<UtilityMeter>  $query
     */
    #[Scope]
    protected function inListOrder(Builder $query): void
    {
        $query->orderByRaw("case kind when 'electricity' then 0 else 1 end")->orderBy('id');
    }

    /**
     * What the meter's bill is called, such as "Electricity bill · 12345678".
     */
    public function billTitle(): string
    {
        return ucfirst($this->kind)." bill · {$this->meter_number}";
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
     * The meter's monthly bills, paid or cancelled.
     *
     * @return HasMany<OtherPayment, $this>
     */
    public function bills(): HasMany
    {
        return $this->hasMany(OtherPayment::class);
    }
}
