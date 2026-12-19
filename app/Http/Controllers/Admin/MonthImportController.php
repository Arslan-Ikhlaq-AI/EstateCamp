<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Concerns\RestoresMonthBackup;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\MonthImportRequest;
use App\Models\Company;
use App\Models\MonthImport;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use RuntimeException;

/**
 * Putting a month's download (see MonthDownloadController) back into a
 * company, for a platform admin when the company lost data. The zip is sent
 * in small parts, as it can be larger than one upload may be. It is then
 * checked, which says what importing it would do, and only then imported.
 */
class MonthImportController extends Controller
{
    use RestoresMonthBackup;

    /**
     * The private disk and folder a zip waits in until it is imported.
     */
    private const DISK = 'local';

    private const FOLDER = 'month-imports';

    /**
     * The largest part of a zip, and the largest zip, in kilobytes.
     */
    private const PART_KB = 1536;

    private const MAX_KB = 4 * 1024 * 1024;

    /**
     * Seconds a month with many records and photos may need.
     */
    private const TIME_LIMIT = 900;

    /**
     * The page to choose a company's zip on, with what was imported before.
     */
    public function create(Company $company): Response
    {
        return Inertia::render('Admin/MonthImport', [
            'company' => $company->only(['id', 'name', 'slug', 'logo_url', 'email']),
            'upload' => (string) Str::uuid(),
            'partSize' => self::PART_KB * 1024,
            'imports' => MonthImport::query()
                ->where('company_id', $company->id)
                ->with('user:id,name')
                ->latest('id')
                ->limit(24)
                ->get()
                ->map(fn (MonthImport $import) => [
                    ...$import->only(['id', 'month', 'added', 'updated', 'files']),
                    'by' => $import->user?->name,
                    'on' => $import->created_at->toIso8601String(),
                ]),
        ]);
    }

    /**
     * Add a part to the end of a zip being sent. `offset` is where it goes:
     * a part sent again after a lost answer is not added twice.
     */
    public function storePart(Request $request, Company $company): JsonResponse
    {
        $validated = $request->validate([
            'upload' => ['required', 'uuid'],
            'offset' => ['required', 'integer', 'min:0', 'max:'.(self::MAX_KB * 1024)],
            'part' => ['required', 'file', 'max:'.self::PART_KB],
        ]);
        $disk = Storage::disk(self::DISK);

        if ((int) $validated['offset'] === 0) {
            $this->clearOldUploads();
        }

        $disk->makeDirectory(self::FOLDER);
        $file = fopen($disk->path($this->uploadPath($request, $company)), 'c+b');

        try {
            flock($file, LOCK_EX);
            $size = fstat($file)['size'];
            abort_if((int) $validated['offset'] > $size, 409);

            ftruncate($file, (int) $validated['offset']);
            fseek($file, (int) $validated['offset']);
            fwrite($file, $request->file('part')->getContent());

            return response()->json(['size' => ftell($file)]);
        } finally {
            fclose($file);
        }
    }

    /**
     * Say what is in the zip and what importing it would do, changing nothing.
     */
    public function check(MonthImportRequest $request, Company $company): JsonResponse
    {
        return response()->json($this->import($request, $company, isTrial: true));
    }

    /**
     * Import the zip, then bring what follows from its records up to date,
     * such as which rooms are let.
     */
    public function store(MonthImportRequest $request, Company $company): JsonResponse
    {
        $result = $this->import($request, $company, isTrial: false);
        $groups = collect($result['groups']);

        MonthImport::query()->create([
            'company_id' => $company->id,
            'user_id' => $request->user()->id,
            'month' => $result['month'],
            'file_name' => $request->validated('file_name'),
            'added' => $groups->sum('added'),
            'updated' => $groups->sum('updated'),
            'files' => $result['files'],
        ]);

        Storage::disk(self::DISK)->delete($this->uploadPath($request, $company));

        try {
            // Not counted as a change, or the next month's file would seem older than what is here.
            Model::withoutTimestamps(fn () => Artisan::call('leasing:refresh'));
        } catch (\Throwable $exception) {
            // It runs every night as well, and the month itself is in.
            report($exception);
        }

        return response()->json($result);
    }

    /**
     * @return array<string, mixed>
     *
     * @throws ValidationException When the zip cannot be imported, with why.
     */
    private function import(MonthImportRequest $request, Company $company, bool $isTrial): array
    {
        $path = $this->uploadPath($request, $company);

        if (! Storage::disk(self::DISK)->exists($path)) {
            throw ValidationException::withMessages(['upload' => 'unreadable']);
        }

        set_time_limit(self::TIME_LIMIT);
        ignore_user_abort(true);

        $lock = Cache::lock("month-import:{$company->id}", self::TIME_LIMIT);

        if (! $lock->get()) {
            throw ValidationException::withMessages(['upload' => 'busy']);
        }

        try {
            $this->openBackup(Storage::disk(self::DISK)->path($path));

            return [
                'month' => $this->backup['month'],
                'takenAt' => $this->backup['taken_at'] ?? null,
                'from' => $this->backup['company']['name'] ?? null,
                ...$this->restoreBackup($company, $request->boolean('bring_back_removed'), $isTrial),
                'isOtherCompany' => ! $this->isOwnBackup && Str::lower(trim((string) ($this->backup['company']['name'] ?? ''))) !== Str::lower(trim($company->name)),
            ];
        } catch (RuntimeException $exception) {
            // A database error is a RuntimeException too, and not for the page.
            if (! in_array($exception->getMessage(), ['unreadable', 'no_backup', 'newer_version', 'damaged'], true)) {
                throw $exception;
            }

            throw ValidationException::withMessages(['upload' => $exception->getMessage()]);
        } finally {
            $lock->release();
        }
    }

    /**
     * Where a zip being sent is kept: each admin's own, for one company.
     */
    private function uploadPath(Request $request, Company $company): string
    {
        return self::FOLDER."/{$company->id}-{$request->user()->id}-{$request->string('upload')}.zip";
    }

    /**
     * Delete zips sent more than a day ago and never imported.
     */
    private function clearOldUploads(): void
    {
        $disk = Storage::disk(self::DISK);

        foreach ($disk->files(self::FOLDER) as $path) {
            if ($disk->lastModified($path) < now()->subDay()->getTimestamp()) {
                $disk->delete($path);
            }
        }
    }
}
