<?php

namespace App\Mcp\Tools\Concerns;

use App\Http\Controllers\Concerns\FiltersByPeriod;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\JsonSchema\Types\Type;
use Illuminate\Validation\ValidationException;
use Laravel\Mcp\Request;

/**
 * The period a tool reads, named as the pages' own period filter names it,
 * so a tool and its page measure the same days.
 */
trait ReadsPeriods
{
    use FiltersByPeriod;

    protected function periodSchema(JsonSchema $schema, string $default): Type
    {
        return $schema->string()->description('Which days: today, this_week, this_month, last_month, this_quarter, last_quarter, this_year, last_year, a month such as 2026-09, a range such as 2026-09-01..2026-09-15, or all. '."Left out, it is {$default}.");
    }

    /**
     * @return array{value: string, name: string, kind: string, from: ?string, to: ?string}
     *
     * @throws ValidationException
     */
    protected function period(Request $request, string $default): array
    {
        $asked = trim((string) $request->string('period')) ?: $default;

        return $this->resolvePeriod($asked)
            ?? throw ValidationException::withMessages(['period' => "\"{$asked}\" is not a period. Use one such as this_month, 2026-09 or 2026-09-01..2026-09-15."]);
    }
}
