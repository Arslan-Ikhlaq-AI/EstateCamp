<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\CollectsMonthRecords;
use App\Http\Controllers\Concerns\PacksMonthBackup;
use App\Http\Controllers\Concerns\WritesWorkbooks;
use App\Models\Company;
use App\Models\MonthDownload;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use ZipArchive;

/**
 * Everything the company recorded in one month as one zip: a folder named
 * after the month, with an Excel file for each subject and the receipts,
 * photos and documents beside them, and a backup a platform admin can
 * import again. The dashboard offers it when a month ends (see
 * MonthDownload), until the user has downloaded it.
 */
class MonthDownloadController extends Controller
{
    use CollectsMonthRecords, PacksMonthBackup, WritesWorkbooks;

    /**
     * Seconds a company with many records and photos may need.
     */
    private const TIME_LIMIT = 600;

    /**
     * Where each file put in the zip is, inside the month's folder, by disk and path.
     *
     * @var array<string, string>
     */
    private array $packedFiles = [];

    public function __invoke(Request $request, string $month): BinaryFileResponse
    {
        $company = $this->currentCompany($request);

        abort_if($month > $company->localNow()->format('Y-m'), 404);

        set_time_limit(self::TIME_LIMIT);
        // Run to the end for someone who closes the page, or the zip would stay behind.
        ignore_user_abort(true);

        $this->monthLocale = $request->query('lang') === 'ar' ? 'ar' : 'en';
        $zipPath = $this->makeZip($request, $company, $month);

        MonthDownload::query()->updateOrCreate(['company_id' => $company->id, 'user_id' => $request->user()->id, 'month' => $month]);

        return response()->download($zipPath, "{$company->slug}-{$month}.zip", ['Content-Type' => 'application/zip'])->deleteFileAfterSend();
    }

    /**
     * Build the month's folder in a zip of its own and give back its path.
     */
    private function makeZip(Request $request, Company $company, string $month): string
    {
        $period = $this->resolvePeriod($month);
        $name = $this->monthName($company->localNow()->setDateFrom($period['from']));
        $folder = $this->fileName("{$company->name} - {$name}");
        $workspace = sys_get_temp_dir().'/month-download-'.Str::random(20);
        $zipPath = "{$workspace}.zip";

        File::makeDirectory($workspace, 0700);

        try {
            $zip = new ZipArchive;

            if ($zip->open($zipPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
                throw new RuntimeException('The month\'s zip could not be made.');
            }

            $workbooks = $this->monthWorkbooks($company, $period);
            $summary = $this->monthSummary($company, $period);
            $mayBackUp = $this->mayBackUp($request->user(), $company);

            if (! $mayBackUp) {
                $summary['summary']['rows']->push([$this->word('summary', 'no_backup')], [$this->word('summary', 'no_backup_why'), null, null]);
            }

            $workbooks = ['summary' => [...$summary, ...$this->addFiles($zip, $workspace, $folder)], ...$workbooks];
            $notes = [$name.' · '.$company->name.' · '.$company->default_currency, $this->word('text', 'prepared').' '.$company->localNow()->format('d/m/Y H:i').' · '.$request->user()->name];
            $number = 0;

            foreach ($workbooks as $subject => $sheets) {
                $path = "{$workspace}/{$subject}.xlsx";
                $this->writeWorkbook($path, $this->namedSheets($sheets, $notes), $this->word('text', 'total'), $this->monthLocale === 'ar');
                $zip->addFile($path, sprintf('%s/%02d %s.xlsx', $folder, ++$number, $this->word('workbooks', $subject)));
            }

            if ($mayBackUp) {
                $this->addBackup($zip, $workspace, $folder, $company, $period);
            }

            // The files are read only now, so the workspace has to last until here.
            if (! $zip->close()) {
                throw new RuntimeException('The month\'s zip could not be saved.');
            }
        } finally {
            File::deleteDirectory($workspace);
        }

        return $zipPath;
    }

    /**
     * Add the receipts, photos and documents of the records collected, and
     * list them in a sheet, saying which could no longer be found.
     *
     * @return array<string, array{columns: array<string, string>, rows: Collection<int, list<mixed>>}>
     */
    private function addFiles(ZipArchive $zip, string $workspace, string $folder): array
    {
        $used = [];
        $rows = [];

        foreach ($this->monthFiles as $index => $file) {
            $isThere = $this->copyFile($file['disk'], $file['path'], "{$workspace}/file-{$index}");
            $folderName = $this->word('folders', $file['folder']);
            $extension = pathinfo($file['path'], PATHINFO_EXTENSION);
            $base = $this->fileName($file['name']);
            $name = $base;

            for ($copy = 2; isset($used[mb_strtolower("{$folderName}/{$name}.{$extension}")]); $copy++) {
                $name = "{$base} ({$copy})";
            }

            $used[mb_strtolower("{$folderName}/{$name}.{$extension}")] = true;
            $name = $extension === '' ? $name : "{$name}.{$extension}";
            $rows[] = [$folderName, $name, $this->word('file_statuses', $isThere ? 'included' : 'missing')];

            if (! $isThere) {
                continue;
            }

            $place = "{$this->word('folders', 'all')}/{$folderName}/{$name}";
            $this->packedFiles["{$file['disk']}:{$file['path']}"] = $place;
            $this->addStored($zip, "{$workspace}/file-{$index}", "{$folder}/{$place}");
        }

        return ['files' => ['columns' => ['folder' => 'text', 'file' => 'text', 'status' => 'text'], 'rows' => collect($rows)]];
    }

    /**
     * Add the backup: a file of records for each table, the files they hold
     * that are not in the month's folder already, and a list of it all.
     *
     * @param  array{from: string, to: string}  $period
     */
    private function addBackup(ZipArchive $zip, string $workspace, string $folder, Company $company, array $period): void
    {
        $place = config('month_backup.folder');
        $records = $this->backupRecords($company, $period, $this->momentsOf($company, $period));
        $files = [];
        $tables = [];
        $number = 0;

        foreach ($this->backupFiles($company, $records) as $key => $file) {
            $packed = $this->packedFiles[$key] ?? null;

            if ($packed === null) {
                $copy = "{$workspace}/backup-".(++$number);

                if (! $this->copyFile($file['disk'], $file['path'], $copy)) {
                    continue;
                }

                $extension = pathinfo($file['path'], PATHINFO_EXTENSION);
                $packed = "{$place}/files/{$number}".($extension === '' ? '' : ".{$extension}");
                $this->addStored($zip, $copy, "{$folder}/{$packed}");
            }

            $files[$key] = $packed;
        }

        foreach ($records as $table => $rows) {
            $json = json_encode(array_values($rows), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
            $tables[$table] = ['records' => count($rows), 'hash' => hash('sha256', $json)];
            $zip->addFromString("{$folder}/{$place}/records/{$table}.json", $json);
        }

        $zip->addFromString("{$folder}/{$place}/backup.json", json_encode([
            'version' => config('month_backup.version'),
            'month' => substr($period['from'], 0, 7),
            'taken_at' => now()->toIso8601String(),
            'source' => $this->backupSource($company),
            'company' => $company->only(['name', 'email']),
            'tables' => $tables,
            'files' => $files,
            'users' => $this->backupUsers($company, $records),
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE));
    }

    /**
     * Copy a stored file to the workspace, and say whether it was there.
     */
    private function copyFile(string $disk, string $path, string $to): bool
    {
        $stream = Storage::disk($disk)->exists($path) ? Storage::disk($disk)->readStream($path) : null;

        if (! $stream) {
            return false;
        }

        file_put_contents($to, $stream);
        fclose($stream);

        return true;
    }

    /**
     * Put a photo or PDF in the zip as it is: they are compressed already.
     */
    private function addStored(ZipArchive $zip, string $path, string $entry): void
    {
        $zip->addFile($path, $entry);
        $zip->setCompressionName($entry, ZipArchive::CM_STORE);
    }

    /**
     * The sheets as writeWorkbook() takes them, in the download's language.
     *
     * @param  array<string, array{columns: array<string, string>, rows: Collection<int, list<mixed>>}>  $sheets
     * @param  list<string>  $notes
     * @return list<array{name: string, title: string, notes: list<string>, columns: list<array{header: string, type: string}>, rows: list<list<mixed>>}>
     */
    private function namedSheets(array $sheets, array $notes): array
    {
        return collect($sheets)->map(fn (array $sheet, string $key) => [
            'name' => $this->word('sheets', $key),
            'title' => $this->word('sheets', $key),
            'notes' => $notes,
            'columns' => collect($sheet['columns'])->map(fn (string $type, string $column) => ['header' => $this->word('columns', $column), 'type' => $type])->values()->all(),
            'rows' => $sheet['rows']->isEmpty() ? [[$this->word('text', 'nothing')]] : $sheet['rows']->values()->all(),
        ])->values()->all();
    }

    /**
     * A name every computer takes for a file or folder.
     */
    private function fileName(string $name): string
    {
        $clean = trim(preg_replace('/[\\\\\/:*?"<>|\x00-\x1F]+/u', '-', Str::squish($name)), ' .-');

        return $clean === '' ? 'file' : mb_substr($clean, 0, 100);
    }
}
