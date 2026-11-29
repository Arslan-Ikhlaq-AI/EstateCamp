<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Reference data; the rows are inserted by the create_property_types_table migration.
 */
#[Fillable(['name', 'slug', 'description', 'sort_order', 'is_active'])]
class PropertyType extends Model
{
    /**
     * The type every new property gets, since the property form no longer asks.
     */
    public const DEFAULT_SLUG = 'worker_accommodation';

    /**
     * The id of the default type, or of the first active type if it is missing.
     */
    public static function defaultId(): ?int
    {
        return static::query()->where('slug', self::DEFAULT_SLUG)->value('id')
            ?? static::query()->where('is_active', true)->orderBy('sort_order')->value('id');
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'sort_order' => 'integer',
            'is_active' => 'boolean',
        ];
    }

    /**
     * @return HasMany<Property, $this>
     */
    public function properties(): HasMany
    {
        return $this->hasMany(Property::class);
    }
}
