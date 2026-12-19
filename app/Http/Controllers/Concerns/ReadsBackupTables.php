<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Company;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * How the tables of a month's backup (config/month_backup.php) hang
 * together, read from the database itself so a new column is never missed.
 */
trait ReadsBackupTables
{
    /**
     * @var array<string, array{columns: array<string, bool>, references: array<string, string>, morphs: list<string>}>
     */
    private array $backupTables = [];

    /**
     * A table's columns, each with whether it may be empty; the columns
     * pointing at another table; and the names of those that say both the
     * table and the record (`chequeable_type`, `chequeable_id`).
     *
     * @return array{columns: array<string, bool>, references: array<string, string>, morphs: list<string>}
     */
    private function backupTable(string $table): array
    {
        return $this->backupTables[$table] ??= (function () use ($table): array {
            $columns = collect(Schema::getColumns($table))->mapWithKeys(fn (array $column) => [$column['name'] => (bool) $column['nullable']])->all();
            $references = [];
            $shared = [];

            foreach (Schema::getForeignKeys($table) as $key) {
                foreach ($key['foreign_columns'] as $index => $foreignColumn) {
                    if ($foreignColumn === 'id' && $key['foreign_table'] !== 'companies') {
                        $references[$key['columns'][$index]] = $key['foreign_table'];
                    } elseif (! in_array($foreignColumn, ['id', 'company_id'], true)) {
                        $shared[$key['columns'][$index]] = [$key['foreign_table'], $foreignColumn];
                    }
                }
            }

            // A key may also name what both records share, such as the client of a payment and of the invoice it pays.
            foreach (array_diff_key($shared, $references) as $column => [$parent, $parentColumn]) {
                $of = $this->backupTable($parent)['references'][$parentColumn] ?? null;

                if ($of !== null) {
                    $references[$column] = $of;
                }
            }

            $morphs = collect(array_keys($columns))
                ->filter(fn (string $column) => str_ends_with($column, '_type') && array_key_exists(Str::beforeLast($column, '_type').'_id', $columns))
                ->map(fn (string $column) => Str::beforeLast($column, '_type'))
                ->reject(fn (string $name) => isset($references["{$name}_id"]))
                ->values()
                ->all();

            return ['columns' => $columns, 'references' => $references, 'morphs' => $morphs];
        })();
    }

    /**
     * The backed-up table a morph name (`head_lease`) stands for.
     */
    private function morphTable(?string $name): ?string
    {
        $model = $name === null ? null : Relation::getMorphedModel($name);
        $table = $model === null ? null : (new $model)->getTable();

        return $table !== null && config("month_backup.tables.{$table}") !== null ? $table : null;
    }

    /**
     * Without records removed in the app.
     */
    private function live(Builder $query, string $table): Builder
    {
        return isset($this->backupTable($table)['columns']['deleted_at']) ? $query->whereNull('deleted_at') : $query;
    }

    /**
     * Where a file column's value is kept: its path on the disk, or null for
     * a link to another site.
     */
    private function storedPath(string $value, string $disk): ?string
    {
        return match (true) {
            $disk !== 'public' => $value,
            str_starts_with($value, '/storage/') => Str::after($value, '/storage/'),
            default => null,
        };
    }

    /**
     * The names of the pictures a quotation's page shows from the company's own.
     *
     * @return list<string>
     */
    private function picturesIn(string $html): array
    {
        preg_match_all('/quotations\/images\/([A-Za-z0-9]+\.(?:jpe?g|png|webp|gif))/i', $html, $found);

        return array_values(array_unique($found[1]));
    }

    /**
     * What tells this company on this server from any other, so a backup
     * coming home is known. A company signed up again is a different one.
     */
    private function backupSource(Company $company): string
    {
        return hash('sha256', "{$company->id}|{$company->created_at?->toDateTimeString()}");
    }
}
