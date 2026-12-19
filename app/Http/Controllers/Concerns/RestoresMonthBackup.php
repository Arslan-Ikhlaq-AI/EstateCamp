<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Company;
use App\Models\Quotation;
use App\Models\Settlement;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Normalizer;
use RuntimeException;
use ZipArchive;

/**
 * Puts a month's download back into a company (see PacksMonthBackup). The
 * records get ids of their own here, and point at each other as before.
 *
 * Nothing newer is ever written over: a record already here is brought up
 * to date only when the backup's was changed later. So the months can be
 * imported in any order, and one more than once. A record removed in the
 * app stays removed unless asked for.
 *
 * The file comes from outside, so nothing in it is taken on trust: every
 * record goes to the chosen company whatever it says, only columns the
 * tables have are written, and files get names of our own.
 */
trait RestoresMonthBackup
{
    use ReadsBackupTables;

    /**
     * The most problems named one by one.
     */
    private const PROBLEMS_SHOWN = 20;

    private ZipArchive $backupZip;

    private Company $target;

    /**
     * @var array{version: int, month: string, taken_at: string, source: string, company: array<string, ?string>, tables: array<string, array{records: int, hash: string}>, files: array<string, string>, users: array<int, string>}
     */
    private array $backup;

    /** The folder the month is in, inside the zip. */
    private string $backupRoot = '';

    /** @var array<string, int> Each file in the zip by its name. */
    private array $zipEntries = [];

    /** Whether the backup was taken from this company on this server. */
    private bool $isOwnBackup = false;

    private bool $bringsBackRemoved = false;

    /** @var array<string, array<int, int>> The record here of each of the backup's, by table. */
    private array $here = [];

    /** @var array<string, array<int, int>> What earlier imports made of the backup's records. */
    private array $links = [];

    /** @var array<string, array<int, ?string>> When a record here was last changed, before this import. */
    private array $changedBefore = [];

    /** @var array<string, array<int, ?string>> When each of the backup's records was last changed. */
    private array $changedInBackup = [];

    /** @var array<string, array<int, true>> The backup's records that gave way to a newer list here. */
    private array $outdated = [];

    /** @var array<int, int> */
    private array $usersHere = [];

    /** @var array<string, string> Files to put back once the records are saved, from zip to `disk:path`. */
    private array $filesToStore = [];

    /** @var array<string, true> Files that are neither a photo nor a PDF. */
    private array $filesLeftOut = [];

    /** @var array{groups: array<string, array<string, int>>, problems: list<array{group: ?string, name: string, reason: string}>, problemCount: int, renumbered: list<array{from: string, to: string}>} */
    private array $report;

    /**
     * Open a zip and read what backup is in it.
     *
     * @throws RuntimeException With why it cannot be imported: unreadable, no_backup, newer_version or damaged.
     */
    private function openBackup(string $path): void
    {
        $this->backupZip = new ZipArchive;

        if ($this->backupZip->open($path, ZipArchive::RDONLY) !== true) {
            throw new RuntimeException('unreadable');
        }

        for ($index = 0; $index < $this->backupZip->numFiles; $index++) {
            // A Mac that unpacked and packed the folder again spells accents its own way.
            $name = (string) $this->backupZip->getNameIndex($index);
            $this->zipEntries[Normalizer::normalize($name) ?: $name] = $index;
        }

        $list = config('month_backup.folder').'/backup.json';
        $found = collect(array_keys($this->zipEntries))->first(fn (string $name) => ($name === $list || str_ends_with($name, "/{$list}")) && ! str_starts_with($name, '__MACOSX'));

        if ($found === null) {
            throw new RuntimeException('no_backup');
        }

        $this->backupRoot = Str::beforeLast($found, $list);
        $backup = json_decode((string) $this->backupZip->getFromIndex($this->zipEntries[$found]), true);

        if (! is_array($backup) || ! is_int($backup['version'] ?? null)) {
            throw new RuntimeException('damaged');
        }

        if ($backup['version'] > config('month_backup.version')) {
            throw new RuntimeException('newer_version');
        }

        $isWhole = preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', (string) ($backup['month'] ?? '')) === 1
            && is_string($backup['source'] ?? null)
            && strlen($backup['source']) === 64
            && collect(['company', 'tables', 'files', 'users'])->every(fn (string $key) => is_array($backup[$key] ?? null));

        if (! $isWhole) {
            throw new RuntimeException('damaged');
        }

        $this->backup = $backup;
    }

    /**
     * Put the backup's records into `$company`, or with `$isTrial` only work
     * out what that would do.
     *
     * @return array<string, mixed> What was done, by kind of record.
     *
     * @throws RuntimeException When the backup was damaged since it was made.
     */
    private function restoreBackup(Company $company, bool $bringsBackRemoved, bool $isTrial): array
    {
        $this->target = $company;
        $this->bringsBackRemoved = $bringsBackRemoved;
        $this->isOwnBackup = $this->backup['source'] === $this->backupSource($company);
        $this->here = $this->links = $this->changedBefore = $this->changedInBackup = $this->outdated = $this->filesToStore = $this->filesLeftOut = [];
        $this->report = ['groups' => [], 'problems' => [], 'problemCount' => 0, 'renumbered' => []];

        $emails = DB::table('users')->where('company_id', $company->id)->pluck('id', 'email');
        $this->usersHere = collect($this->backup['users'])->map(fn (mixed $email) => is_string($email) ? $emails->get($email) : null)->filter()->all();

        foreach (DB::table('month_import_links')->where('company_id', $company->id)->where('source', $this->backup['source'])->get() as $link) {
            $this->links[$link->table_name][$link->source_id] = (int) $link->local_id;
        }

        DB::beginTransaction();

        try {
            foreach (config('month_backup.tables') as $table => $spec) {
                $this->restoreTable($table, $spec);
            }

            $isTrial ? DB::rollBack() : DB::commit();
        } catch (\Throwable $exception) {
            DB::rollBack();

            throw $exception;
        }

        $files = $isTrial ? count($this->filesToStore) : $this->storeFiles();

        return [...$this->report, 'files' => $files, 'filesLeftOut' => count($this->filesLeftOut)];
    }

    /**
     * @param  array<string, mixed>  $spec
     */
    private function restoreTable(string $table, array $spec): void
    {
        $rows = $this->backedUpRows($table);
        $lists = isset($spec['set']) ? $this->newerLists($table, $spec['set'], $rows) : null;
        $links = [];

        foreach ($rows as $row) {
            $sourceId = (int) $row['id'];
            $this->changedInBackup[$table][$sourceId] = $this->moment($row['updated_at'] ?? null);
            $values = $this->valuesHere($table, $spec, $row);

            if ($values === null && $this->isOfOutdated($table, $row)) {
                $this->outdated[$table][$sourceId] = true;

                continue;
            }

            if ($values === null) {
                $this->addProblem($spec, $row, 'missing');

                continue;
            }

            $local = $this->findHere($table, $spec, $row, $values);
            $group = $spec['group'] ?? null;

            if ($local === null && $this->isBuiltIn($spec, $row)) {
                $this->addProblem($spec, $row, 'missing');

                continue;
            }

            if ($local === null && $lists !== null && ! in_array($lists[$this->listKey($spec['set'], $values)] ?? 'empty', ['empty', 'newer'], true)) {
                // The list here is as new or newer, and does not have it any more.
                $this->outdated[$table][$sourceId] = true;
                $this->count($group, 'kept');

                continue;
            }

            try {
                // Each write can fail by itself without losing the rest.
                $localId = DB::transaction(fn () => $this->saveRow($table, $spec, $row, $values, $local));
            } catch (QueryException $exception) {
                Log::warning('A record of a month backup could not be imported.', ['company' => $this->target->id, 'table' => $table, 'id' => $sourceId, 'error' => $exception->getMessage()]);
                $this->addProblem($spec, $row, 'refused');

                continue;
            }

            $this->here[$table][$sourceId] = $localId;

            if ((! $this->isOwnBackup || $localId !== $sourceId) && ($this->links[$table][$sourceId] ?? null) !== $localId) {
                $links[] = ['company_id' => $this->target->id, 'source' => $this->backup['source'], 'table_name' => $table, 'source_id' => $sourceId, 'local_id' => $localId];
            }
        }

        foreach (array_chunk($links, 500) as $chunk) {
            DB::table('month_import_links')->upsert($chunk, ['company_id', 'source', 'table_name', 'source_id'], ['local_id']);
        }

        if ($lists !== null) {
            $this->dropReplaced($table, $spec['set'], array_keys($lists, 'newer', true));
        }
    }

    /**
     * A table's records from the backup, oldest first.
     *
     * @return list<array<string, scalar|null>>
     */
    private function backedUpRows(string $table): array
    {
        $listed = $this->backup['tables'][$table] ?? null;

        if ($listed === null) {
            return [];
        }

        $index = $this->zipEntries[$this->backupRoot.config('month_backup.folder')."/records/{$table}.json"] ?? null;
        $json = $index === null ? false : $this->backupZip->getFromIndex($index);

        if ($json === false || ! is_array($listed) || hash('sha256', $json) !== ($listed['hash'] ?? null)) {
            throw new RuntimeException('damaged');
        }

        $rows = json_decode($json, true);
        $isSound = is_array($rows) && collect($rows)->every(fn (mixed $row) => is_array($row) && is_int($row['id'] ?? null) && collect($row)->every(fn (mixed $value) => $value === null || is_scalar($value)));

        if (! $isSound) {
            throw new RuntimeException('damaged');
        }

        return collect($rows)->sortBy('id')->values()->all();
    }

    /**
     * A backup's record as it would be here: only the table's columns, in
     * this company, pointing at the records here. Null when something it
     * cannot do without is not here.
     *
     * @param  array<string, mixed>  $spec
     * @param  array<string, scalar|null>  $row
     * @return array<string, mixed>|null
     */
    private function valuesHere(string $table, array $spec, array $row): ?array
    {
        ['columns' => $columns, 'references' => $references, 'morphs' => $morphs] = $this->backupTable($table);
        $values = array_diff_key(array_intersect_key($row, $columns), ['id' => true]);

        if (isset($columns['company_id'])) {
            $values['company_id'] = $this->target->id;
        }

        foreach ($references as $column => $parent) {
            if (($values[$column] ?? null) === null) {
                continue;
            }

            $values[$column] = $parent === 'users' ? $this->usersHere[$row[$column]] ?? null : $this->here[$parent][$row[$column]] ?? null;

            if ($values[$column] === null && ! $columns[$column]) {
                return null;
            }
        }

        foreach ($morphs as $morph) {
            if (($values["{$morph}_id"] ?? null) === null) {
                continue;
            }

            $parent = $this->morphTable((string) $row["{$morph}_type"]);
            $values["{$morph}_id"] = $parent === null ? null : $this->here[$parent][$row["{$morph}_id"]] ?? null;

            if ($values["{$morph}_id"] === null) {
                return null;
            }
        }

        foreach ($spec['html'] ?? [] as $column) {
            $values[$column] = Quotation::safeHtml((string) ($values[$column] ?? ''));

            foreach ($this->picturesIn($values[$column]) as $name) {
                $this->keepForLater("picture:{$name}", 'local', "quotations/{$this->target->id}/images/{$name}");
            }
        }

        foreach (array_keys($values) as $column) {
            // A link is shown to be clicked, so only to a web page.
            if (str_ends_with($column, '_url') && ! isset($spec['files'][$column]) && filled($values[$column]) && ! $this->isWebLink((string) $values[$column])) {
                $values[$column] = $columns[$column] ? null : '';
            }
        }

        if ($table === (new Settlement)->getTable() && filled($values['cheque_changes'] ?? null)) {
            $values['cheque_changes'] = $this->chequeChangesHere((string) $values['cheque_changes']);
        }

        return $values;
    }

    /**
     * Whether the record belongs to one that gave way to a newer list here,
     * such as a step of a cheque since replaced.
     *
     * @param  array<string, scalar|null>  $row
     */
    private function isOfOutdated(string $table, array $row): bool
    {
        ['references' => $references, 'morphs' => $morphs] = $this->backupTable($table);

        return collect($references)->contains(fn (string $parent, string $column) => isset($this->outdated[$parent][$row[$column] ?? 0]))
            || collect($morphs)->contains(fn (string $morph) => isset($this->outdated[$this->morphTable((string) ($row["{$morph}_type"] ?? '')) ?? ''][$row["{$morph}_id"] ?? 0]));
    }

    /**
     * The cheques a deposit stood in for, which a settlement keeps to undo it.
     */
    private function chequeChangesHere(string $json): string
    {
        return collect(json_decode($json, true) ?: [])
            ->filter(fn (mixed $change) => is_array($change) && isset($this->here['cheques'][$change['id'] ?? 0]))
            ->map(fn (array $change) => [...$change, 'id' => $this->here['cheques'][$change['id']], 'cheque_status_id' => $this->here['cheque_statuses'][$change['cheque_status_id'] ?? 0] ?? null])
            ->values()
            ->toJson();
    }

    /**
     * The record already here that the backup's is, if any: the one an
     * earlier import made of it, the same one on its own server, one added
     * at the same moment, or one that means the same thing.
     *
     * @param  array<string, mixed>  $spec
     * @param  array<string, scalar|null>  $row
     * @param  array<string, mixed>  $values
     */
    private function findHere(string $table, array $spec, array $row, array $values): ?object
    {
        $isList = $spec['list'] ?? false;
        $taken = array_flip($this->here[$table] ?? []);
        $isFree = fn (?object $local): bool => $local !== null && ! isset($taken[$local->id]);
        $addedAt = $this->moment($row['created_at'] ?? null);

        if (! $isList) {
            $linked = $this->links[$table][$row['id']] ?? null;
            $local = $linked === null ? null : $this->recordsHere($table, $spec, $values)->where('id', $linked)->first();

            if ($isFree($local)) {
                return $local;
            }

            $local = $this->isOwnBackup && $addedAt !== null ? $this->recordsHere($table, $spec, $values)->where('id', $row['id'])->first() : null;

            if ($isFree($local) && $this->moment($local->created_at) === $addedAt) {
                return $local;
            }
        }

        $sets = $isList || $addedAt === null || ! isset($spec['same']) ? [] : [['created_at', ...$spec['same']]];

        foreach ([...$sets, ...$spec['match'] ?? []] as $columns) {
            $isMoment = $columns[0] === 'created_at';

            // Without a moment to go by, an empty column says nothing.
            if (! $isMoment && collect($columns)->contains(fn (string $column) => blank($values[$column] ?? null))) {
                continue;
            }

            $query = $this->recordsHere($table, $spec, $values);

            foreach ($columns as $column) {
                $query->where($column, $values[$column] ?? null);
            }

            $local = ($isMoment ? $query : $this->live($query, $table))->orderBy('id')->limit(200)->get()->first($isFree);

            if ($local !== null) {
                return $local;
            }
        }

        return null;
    }

    /**
     * A table's records here that this company may be given: its own, or for
     * a table without a company, those of the same parent.
     *
     * @param  array<string, mixed>  $spec
     * @param  array<string, mixed>  $values
     */
    private function recordsHere(string $table, array $spec, array $values): Builder
    {
        $query = DB::table($table);

        return match (true) {
            ! isset($this->backupTable($table)['columns']['company_id']) => ($spec['list'] ?? false) ? $query : $query->where($spec['with'][0], $values[$spec['with'][0]]),
            $spec['list'] ?? false => $query->where(fn (Builder $query) => $query->whereNull('company_id')->orWhere('company_id', $this->target->id)),
            default => $query->where('company_id', $this->target->id),
        };
    }

    /**
     * Add the record, bring the one here up to date, or leave it be.
     *
     * @param  array<string, mixed>  $spec
     * @param  array<string, scalar|null>  $row
     * @param  array<string, mixed>  $values
     * @return int Its id here.
     */
    private function saveRow(string $table, array $spec, array $row, array $values, ?object $local): int
    {
        $group = $spec['group'] ?? null;
        $files = $this->filesHere($spec, $row, $local);

        if ($local === null) {
            $values = $this->withFreeNumbers($table, $spec, [...$values, ...$files]);

            // One sign-in belongs to one staff record, and the one here may have it already.
            if ($table === 'staff_members' && $values['user_id'] !== null && DB::table($table)->where('user_id', $values['user_id'])->exists()) {
                $values['user_id'] = null;
            }

            $id = DB::table($table)->insertGetId($values);
            $this->storeLater($spec, $row, $files);
            $this->count($group, 'added');

            return $id;
        }

        $localChange = $this->moment($local->updated_at ?? null);
        $this->changedBefore[$table][$local->id] = $localChange;

        // A built-in entry is every company's.
        if (($spec['list'] ?? false) && ($local->company_id ?? null) === null) {
            return $local->id;
        }

        $isRemovedHere = ($local->deleted_at ?? null) !== null && ($values['deleted_at'] ?? null) === null;
        $isNewer = ($change = $this->moment($row['updated_at'] ?? null)) !== null && $change > (string) $localChange;

        if (! $isNewer && ! ($isRemovedHere && $this->bringsBackRemoved)) {
            $this->storeLater($spec, $row, array_filter($files, fn (?string $value, string $column) => $value !== null && $value === $local->{$column}, ARRAY_FILTER_USE_BOTH));
            $this->count($group, $isRemovedHere ? 'removed' : 'kept');

            return $local->id;
        }

        $references = $this->backupTable($table)['references'];
        // What the backup could not place keeps what is here: who did it, or the contract it renewed.
        $values = array_filter($values, fn (mixed $value, string $column) => ! (isset($references[$column]) && $value === null && ($row[$column] ?? null) !== null), ARRAY_FILTER_USE_BOTH);
        $numbers = array_filter($spec['number'] ?? [], fn (string $column) => ($values[$column] ?? null) !== $local->{$column});
        $values = $this->withFreeNumbers($table, [...$spec, 'number' => $numbers, 'token' => null], [...$values, ...$files], $local->id);

        unset($values['created_at'], $values['user_id']);

        if (isset($spec['token'])) {
            unset($values[$spec['token']]);
        }

        DB::table($table)->where('id', $local->id)->update($values);
        $this->storeLater($spec, $row, $files);
        $this->count($group, 'updated');

        return $local->id;
    }

    /**
     * The values with document numbers no other record has: "-R" is added to
     * one given to something else since.
     *
     * @param  array<string, mixed>  $spec
     * @param  array<string, mixed>  $values
     * @return array<string, mixed>
     */
    private function withFreeNumbers(string $table, array $spec, array $values, ?int $except = null): array
    {
        foreach ($spec['number'] ?? [] as $column) {
            $number = $values[$column] ?? null;

            if ($number === null) {
                continue;
            }

            $isTaken = fn (string $number): bool => DB::table($table)
                ->where($column, $number)
                // A configuration list's names are shared by every company.
                ->when(! ($spec['list'] ?? false), fn (Builder $query) => $this->live($query->where('company_id', $this->target->id), $table))
                ->when($except !== null, fn (Builder $query) => $query->where('id', '!=', $except))
                ->exists();

            for ($try = 1, $free = $number; $isTaken($free); $try++) {
                $free = "{$number}-R".($try === 1 ? '' : $try);
            }

            if ($free !== $number) {
                $values[$column] = $free;
                $this->report['renumbered'][] = ['from' => (string) $number, 'to' => $free];
            }
        }

        $token = $spec['token'] ?? null;

        if ($token !== null && DB::table($table)->where($token, $values[$token])->exists()) {
            $values[$token] = Str::random(40);
        }

        return $values;
    }

    /**
     * Whether a record is a configuration list's built-in entry, which only
     * the app itself adds.
     *
     * @param  array<string, mixed>  $spec
     * @param  array<string, scalar|null>  $row
     */
    private function isBuiltIn(array $spec, array $row): bool
    {
        return ($spec['list'] ?? false) && ($row['company_id'] ?? null) === null;
    }

    /**
     * Which side has the newer list for each parent, such as a contract's
     * cheques: the backup ("newer") or the records here ("kept"), or whether
     * there is nothing here yet ("empty").
     *
     * @param  list<array<string, scalar|null>>  $rows
     * @return array<string, 'empty'|'newer'|'kept'>
     */
    private function newerLists(string $table, string $set, array $rows): array
    {
        $isMorph = in_array($set, $this->backupTable($table)['morphs'], true);
        $hasTimes = isset($this->backupTable($table)['columns']['updated_at']);
        $column = $isMorph ? "{$set}_id" : $set;
        $lists = [];

        foreach (collect($rows)->groupBy(fn (array $row) => $isMorph ? "{$row["{$set}_type"]}:{$row[$column]}" : $row[$column]) as $members) {
            $first = $members->first();
            $parent = $isMorph ? $this->morphTable((string) $first["{$set}_type"]) : $this->backupTable($table)['references'][$set];
            $parentId = $this->here[$parent][$first[$column]] ?? null;

            if ($parentId === null) {
                continue;
            }

            $here = DB::table($table)->where($column, $parentId)->when($isMorph, fn (Builder $query) => $query->where("{$set}_type", $first["{$set}_type"]));
            $key = $this->listKey($set, [$set => $parentId, "{$set}_id" => $parentId, "{$set}_type" => $first["{$set}_type"] ?? null]);

            if (! (clone $here)->exists()) {
                $lists[$key] = 'empty';

                continue;
            }

            $latestHere = max($hasTimes ? (string) $this->moment((clone $here)->max('updated_at')) : '', (string) ($this->changedBefore[$parent][$parentId] ?? ''));
            $latestInBackup = max($members->map(fn (array $row) => (string) $this->moment($row['updated_at'] ?? null))->max(), (string) ($this->changedInBackup[$parent][$first[$column]] ?? ''));
            $lists[$key] = $latestInBackup > $latestHere ? 'newer' : 'kept';
        }

        return $lists;
    }

    /**
     * @param  array<string, mixed>  $values
     */
    private function listKey(string $set, array $values): string
    {
        return isset($values["{$set}_type"]) ? "{$values["{$set}_type"]}:{$values["{$set}_id"]}" : ":{$values[$set]}";
    }

    /**
     * Take away what newer lists no longer have.
     *
     * @param  list<string>  $lists
     */
    private function dropReplaced(string $table, string $set, array $lists): void
    {
        $kept = array_flip($this->here[$table] ?? []);

        foreach ($lists as $key) {
            [$type, $parentId] = explode(':', $key);
            $ids = DB::table($table)
                ->when($type !== '', fn (Builder $query) => $query->where("{$set}_type", $type)->where("{$set}_id", $parentId), fn (Builder $query) => $query->where($set, $parentId))
                ->pluck('id')
                ->reject(fn (int $id) => isset($kept[$id]));

            if ($ids->isNotEmpty()) {
                DB::table($table)->whereIn('id', $ids)->delete();
            }
        }
    }

    /**
     * Where each of a record's files is kept here. One already kept stays
     * where it is; any other gets a name of our own, always the same for
     * the same file, so importing it twice does not keep it twice.
     *
     * @param  array<string, mixed>  $spec
     * @param  array<string, scalar|null>  $row
     * @return array<string, ?string>
     */
    private function filesHere(array $spec, array $row, ?object $local): array
    {
        $files = [];

        foreach ($spec['files'] ?? [] as $column => ['disk' => $disk, 'folder' => $folder]) {
            if (! array_key_exists($column, $row)) {
                continue;
            }

            $value = (string) $row[$column];
            $path = $value === '' ? null : $this->storedPath($value, $disk);

            $files[$column] = match (true) {
                $value === '' => null,
                $path === null => $this->isWebLink($value) ? $value : '',
                // The same file it has now: the record here says so, not the backup.
                $this->isOwnBackup && $local !== null && $local->{$column} === $value => $value,
                default => ($disk === 'public' ? '/storage/' : '')."{$folder}/{$this->target->id}/restored/".hash('sha256', "{$this->backup['source']}|{$disk}|{$path}").'.'.$this->extensionOf($path),
            };
        }

        return $files;
    }

    /**
     * @param  array<string, mixed>  $spec
     * @param  array<string, scalar|null>  $row
     * @param  array<string, ?string>  $files
     */
    private function storeLater(array $spec, array $row, array $files): void
    {
        foreach (array_filter($files) as $column => $value) {
            $disk = $spec['files'][$column]['disk'];
            $from = $this->storedPath((string) $row[$column], $disk);
            $to = $this->storedPath($value, $disk);

            if ($from !== null && $to !== null) {
                $this->keepForLater("{$disk}:{$from}", $disk, $to);
            }
        }
    }

    /**
     * Note a file to put back, unless it is here already or not in the backup.
     */
    private function keepForLater(string $key, string $disk, string $to): void
    {
        $name = $this->backup['files'][$key] ?? null;

        if (! is_string($name) || ! isset($this->zipEntries[$this->entryName($name)]) || Storage::disk($disk)->exists($to)) {
            return;
        }

        if ($this->extensionOf($to) === 'bin') {
            $this->filesLeftOut[$key] = true;
        } else {
            $this->filesToStore["{$disk}:{$to}"] ??= $name;
        }
    }

    private function entryName(string $name): string
    {
        return Normalizer::normalize($this->backupRoot.$name) ?: $this->backupRoot.$name;
    }

    private function extensionOf(string $path): string
    {
        $extension = strtolower(pathinfo($path, PATHINFO_EXTENSION));

        return in_array($extension, ['jpg', 'jpeg', 'png', 'webp', 'gif', 'pdf'], true) ? $extension : 'bin';
    }

    /**
     * Put the files noted back on their disks: photos and PDFs only.
     *
     * @return int How many.
     */
    private function storeFiles(): int
    {
        $stored = 0;

        foreach ($this->filesToStore as $place => $name) {
            [$disk, $path] = explode(':', $place, 2);
            $source = $this->backupZip->getStreamIndex($this->zipEntries[$this->entryName($name)]);

            if ($source === false) {
                continue;
            }

            $copy = tmpfile();
            stream_copy_to_stream($source, $copy);
            fclose($source);
            $type = mime_content_type(stream_get_meta_data($copy)['uri']);

            if (in_array($type, config('month_backup.file_types'), true)) {
                rewind($copy);
                $stored += (int) Storage::disk($disk)->writeStream($path, $copy);
            } else {
                $this->filesLeftOut[$place] = true;
            }

            if (is_resource($copy)) {
                fclose($copy);
            }
        }

        return $stored;
    }

    private function isWebLink(string $value): bool
    {
        return preg_match('/^https?:\/\//i', $value) === 1;
    }

    /**
     * A date and time to the second, so two can be compared as text.
     */
    private function moment(mixed $value): ?string
    {
        return $value === null ? null : substr(str_replace('T', ' ', (string) $value), 0, 19);
    }

    private function count(?string $group, string $outcome): void
    {
        if ($group !== null) {
            $this->report['groups'][$group] ??= ['added' => 0, 'updated' => 0, 'kept' => 0, 'removed' => 0, 'failed' => 0];
            $this->report['groups'][$group][$outcome]++;
        }
    }

    /**
     * @param  array<string, mixed>  $spec
     * @param  array<string, scalar|null>  $row
     */
    private function addProblem(array $spec, array $row, string $reason): void
    {
        $this->count($spec['group'] ?? null, 'failed');
        $this->report['problemCount']++;

        if (count($this->report['problems']) < self::PROBLEMS_SHOWN) {
            $name = collect([...$spec['number'] ?? [], 'name', 'full_name', 'title', 'room_number', 'shop_number', 'apartment_number', 'cheque_number'])->map(fn (string $column) => $row[$column] ?? null)->first(fn (mixed $value) => filled($value));
            $this->report['problems'][] = ['group' => $spec['group'] ?? null, 'name' => (string) ($name ?? "#{$row['id']}"), 'reason' => $reason];
        }
    }
}
