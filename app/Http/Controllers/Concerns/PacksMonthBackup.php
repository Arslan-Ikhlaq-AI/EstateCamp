<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Company;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The backup inside a month's download: the month's records exactly as the
 * database holds them, with everything they point at, for a platform admin
 * to import again (see RestoresMonthBackup). config/month_backup.php says
 * which records go in.
 */
trait PacksMonthBackup
{
    use ReadsBackupTables;

    /**
     * Ids asked for in one query.
     */
    private const BACKUP_CHUNK = 1000;

    /**
     * Whether `$user` may open every page their company has. A backup
     * missing what they may not see could not be put back whole, so theirs
     * has none.
     */
    private function mayBackUp(User $user, Company $company): bool
    {
        $pages = array_filter(User::allPermissions(), fn (string $permission) => str_ends_with($permission, '.view') && $company->hasFeature(Str::beforeLast($permission, '.')));

        return array_diff($pages, $user->permissionKeys()) === [];
    }

    /**
     * The month's records by table and id.
     *
     * @param  array{from: string, to: string}  $period
     * @param  array{0: CarbonImmutable, 1: CarbonImmutable}  $moments  The month's first and last moment.
     * @return array<string, array<int, array<string, mixed>>>
     */
    private function backupRecords(Company $company, array $period, array $moments): array
    {
        $specs = config('month_backup.tables');
        $records = array_map(fn () => [], $specs);
        $waiting = [];

        $add = function (string $table, iterable $rows) use (&$records, &$waiting): void {
            foreach ($rows as $row) {
                if (! isset($records[$table][$row->id])) {
                    $records[$table][$row->id] = $waiting[$table][$row->id] = (array) $row;
                }
            }
        };

        foreach ($specs as $table => $spec) {
            $query = $this->monthRecords($table, $spec, $company, $period, $moments);

            if ($query !== null) {
                $add($table, $query->get());
            }
        }

        // Follow what each record points at and what belongs to it, until nothing new turns up.
        while ($waiting !== []) {
            $table = array_key_first($waiting);
            $rows = collect($waiting[$table]);
            unset($waiting[$table]);

            ['references' => $references, 'morphs' => $morphs] = $this->backupTable($table);

            foreach (array_diff_key($references, array_flip($specs[$table]['loose'] ?? [])) as $column => $parent) {
                if (isset($specs[$parent])) {
                    $add($parent, $this->recordsOf($parent, 'id', $rows->pluck($column)->filter()->unique()->diff(array_keys($records[$parent]))->all()));
                }
            }

            foreach ($morphs as $morph) {
                foreach ($rows->whereNotNull("{$morph}_id")->groupBy("{$morph}_type") as $type => $pointing) {
                    $parent = $this->morphTable($type);

                    if ($parent !== null) {
                        $add($parent, $this->recordsOf($parent, 'id', $pointing->pluck("{$morph}_id")->unique()->diff(array_keys($records[$parent]))->all()));
                    }
                }
            }

            foreach ($specs as $child => $spec) {
                foreach ($spec['with'] ?? [] as $link) {
                    $isMorph = in_array($link, $this->backupTable($child)['morphs'], true);

                    if ($isMorph || ($this->backupTable($child)['references'][$link] ?? null) === $table) {
                        $add($child, $this->recordsOf($child, $isMorph ? "{$link}_id" : $link, $rows->keys()->all(), fn (Builder $query) => $this->live($query, $child)
                            ->when($isMorph, fn (Builder $query) => $query->where("{$link}_type", $this->morphName($table)))));
                    }
                }
            }
        }

        return array_filter($records);
    }

    /**
     * The records of a table that are the month's own, or null when it has
     * none but through others.
     *
     * @param  array<string, mixed>  $spec
     * @param  array{from: string, to: string}  $period
     * @param  array{0: CarbonImmutable, 1: CarbonImmutable}  $moments
     */
    private function monthRecords(string $table, array $spec, Company $company, array $period, array $moments): ?Builder
    {
        $columns = $this->backupTable($table)['columns'];

        if (! isset($columns['company_id'])) {
            return null;
        }

        $query = $this->live(DB::table($table)->where('company_id', $company->id), $table)->orderBy('id');

        if ($spec['all'] ?? false) {
            return $query;
        }

        return $query->where(function (Builder $query) use ($spec, $columns, $period, $moments) {
            foreach ($spec['dates'] ?? [] as $column) {
                $query->orWhere(fn (Builder $query) => $query->whereDate($column, '>=', $period['from'])->whereDate($column, '<=', $period['to']));
            }

            if (isset($spec['during'])) {
                [$first, $last] = $spec['during'];
                $query->orWhere(fn (Builder $query) => $query->whereDate($first, '<=', $period['to'])
                    ->where(fn (Builder $query) => $query->whereNull($last)->orWhereDate($last, '>=', $period['from'])));
            }

            foreach (['created_at', 'updated_at'] as $column) {
                if (isset($columns[$column])) {
                    $query->orWhereBetween($column, $moments);
                }
            }

            // A table with neither is only reached through its parent.
            $query->orWhereRaw('1 = 0');
        });
    }

    /**
     * Records of a table by the ids in one of its columns.
     *
     * @param  list<int>  $ids
     * @param  (callable(Builder): Builder)|null  $narrow
     * @return iterable<object>
     */
    private function recordsOf(string $table, string $column, array $ids, ?callable $narrow = null): iterable
    {
        foreach (array_chunk($ids, self::BACKUP_CHUNK) as $chunk) {
            $query = DB::table($table)->whereIn($column, $chunk)->orderBy('id');

            yield from ($narrow === null ? $query : $narrow($query))->get();
        }
    }

    private function morphName(string $table): ?string
    {
        foreach (Relation::morphMap() as $name => $model) {
            if ((new $model)->getTable() === $table) {
                return $name;
            }
        }

        return null;
    }

    /**
     * The files the records hold, pictures inside quotations included, by
     * the key the backup lists them under.
     *
     * @param  array<string, array<int, array<string, mixed>>>  $records
     * @return array<string, array{disk: string, path: string}>
     */
    private function backupFiles(Company $company, array $records): array
    {
        $files = [];

        foreach ($records as $table => $rows) {
            $spec = config("month_backup.tables.{$table}");

            foreach ($rows as $row) {
                foreach ($spec['files'] ?? [] as $column => ['disk' => $disk]) {
                    $path = filled($row[$column] ?? null) ? $this->storedPath($row[$column], $disk) : null;

                    if ($path !== null) {
                        $files["{$disk}:{$path}"] = ['disk' => $disk, 'path' => $path];
                    }
                }

                foreach ($spec['html'] ?? [] as $column) {
                    foreach ($this->picturesIn((string) $row[$column]) as $name) {
                        $files["picture:{$name}"] = ['disk' => 'local', 'path' => "quotations/{$company->id}/images/{$name}"];
                    }
                }
            }
        }

        return $files;
    }

    /**
     * The users the records name, by id, so they can be found again by
     * their email. Nothing else of them is kept.
     *
     * @param  array<string, array<int, array<string, mixed>>>  $records
     * @return array<int, string>
     */
    private function backupUsers(Company $company, array $records): array
    {
        $named = collect($records)->flatMap(function (array $rows, string $table) {
            $columns = array_keys($this->backupTable($table)['references'], 'users', true);

            return collect($rows)->flatMap(fn (array $row) => array_values(array_intersect_key($row, array_flip($columns))));
        })->filter()->unique();

        return DB::table('users')->where('company_id', $company->id)->pluck('email', 'id')->intersectByKeys($named->flip())->all();
    }
}
