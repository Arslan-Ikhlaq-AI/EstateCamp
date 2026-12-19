<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One use of a tool of the MCP server: who used it, what they asked it for
 * and how it went. What it answered is not kept.
 */
#[Fillable(['company_id', 'user_id', 'tool', 'arguments', 'outcome', 'duration_ms'])]
class AssistantToolCall extends Model
{
    public const OUTCOMES = ['answered', 'refused', 'failed'];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'arguments' => 'array',
            'duration_ms' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
