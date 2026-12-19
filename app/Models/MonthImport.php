<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A month's download (`month`, as `2026-12`) put back into a company by a
 * platform admin: how many records it added and brought up to date, and how
 * many photos and files it put back.
 */
#[Fillable(['company_id', 'user_id', 'month', 'file_name', 'added', 'updated', 'files'])]
class MonthImport extends Model
{
    /**
     * The platform admin who imported it.
     *
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
