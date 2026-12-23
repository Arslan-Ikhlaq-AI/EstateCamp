<?php

namespace App\Models;

use App\Models\Concerns\LimitedToCamps;
use Database\Factories\CashHandoverFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * An admin confirming the camp boss's cash at a property: the cash
 * collected less what was spent out of it, plus what the camp boss still
 * held from the last handover, is what was due. The admin enters what they
 * actually received; whatever is not taken stays with the camp boss
 * (`kept`) for the next expenses and is due in the next handover. Below
 * nothing the company owed the camp boss, and `received` is what the admin
 * paid them, as a negative amount.
 *
 * The latest handover at a property holds what the camp boss keeps now.
 */
class CashHandover extends Model
{
    /** @use HasFactory<CashHandoverFactory> */
    use HasFactory, LimitedToCamps;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'collected' => 'decimal:2',
            'spent' => 'decimal:2',
            'kept_before' => 'decimal:2',
            'due' => 'decimal:2',
            'received' => 'decimal:2',
            'kept' => 'decimal:2',
        ];
    }

    /**
     * What the camp boss keeps at `$property` from its latest handover:
     * money they hold for the next expenses, or, below nothing, what the
     * company still owes them.
     */
    public static function keptAt(Property $property): float
    {
        return (float) (self::latestAt($property)?->kept ?? 0);
    }

    /**
     * The latest handover at `$property`, if there was one.
     */
    public static function latestAt(Property $property): ?self
    {
        return self::query()
            ->where('company_id', $property->company_id)
            ->where('property_id', $property->id)
            ->latest('id')
            ->first();
    }

    /**
     * @return array{id: int, on: string|null, receivedBy: string|null, collected: float, spent: float, keptBefore: float, due: float, received: float, kept: float, note: string|null}
     */
    public function details(): array
    {
        return [
            'id' => $this->id,
            'on' => $this->created_at?->toDateString(),
            'receivedBy' => $this->receivedBy?->name,
            'collected' => (float) $this->collected,
            'spent' => (float) $this->spent,
            'keptBefore' => (float) $this->kept_before,
            'due' => (float) $this->due,
            'received' => (float) $this->received,
            'kept' => (float) $this->kept,
            'note' => $this->note,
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
     * @return BelongsTo<Property, $this>
     */
    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }

    /**
     * The admin who confirmed it.
     *
     * @return BelongsTo<User, $this>
     */
    public function receivedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'received_by');
    }
}
