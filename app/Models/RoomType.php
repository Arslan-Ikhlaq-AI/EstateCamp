<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Reference data; the rows are inserted by the create_room_types_table migration.
 * Every room is a dormitory (see dormitoryId()).
 */
#[Fillable(['name', 'slug', 'description', 'sort_order', 'is_active'])]
class RoomType extends Model
{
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
     * The dormitory type every room has, added back if it was deleted.
     */
    public static function dormitoryId(): int
    {
        return self::query()->firstOrCreate(
            ['slug' => 'dormitory'],
            ['name' => 'Dormitory', 'sort_order' => (int) self::query()->max('sort_order') + 1, 'is_active' => true],
        )->id;
    }

    /**
     * @return HasMany<Room, $this>
     */
    public function rooms(): HasMany
    {
        return $this->hasMany(Room::class);
    }
}
