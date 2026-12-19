<?php

namespace App\Console\Commands;

use App\Models\HelpFile;
use App\Models\HelpGuide;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;

/**
 * Saves the help centre to the database: the guides from
 * resources/help/guides.json and, from the folder given with --files, their
 * videos and documents, named after the guide and the language
 * (rooms-en.mp4 with its cover rooms-en.webp, captions rooms-en.vtt and step
 * times rooms-en.json, and rooms-en.pdf). Safe to run again: each guide and file is matched by its
 * name, and files not in the folder are kept as they are.
 */
#[Signature('help:sync {--files= : The folder holding the videos and documents}')]
#[Description('Save the help guides, and their videos and documents, to the database')]
class SyncHelpGuides extends Command
{
    private const TYPES = ['video' => 'mp4', 'document' => 'pdf'];

    public function handle(): int
    {
        $guides = File::json(resource_path('help/guides.json'));

        foreach ($guides as $position => $guide) {
            HelpGuide::updateOrCreate(['key' => $guide['key']], [...Arr::except($guide, 'key'), 'sort_order' => $position]);
        }

        HelpGuide::query()->whereNotIn('key', array_column($guides, 'key'))->get()->each->delete();
        $this->info(count($guides).' guides saved.');

        $folder = $this->option('files');

        if ($folder === null) {
            return self::SUCCESS;
        }

        if (! File::isDirectory($folder)) {
            $this->error("There is no folder at {$folder}.");

            return self::FAILURE;
        }

        $saved = HelpGuide::all()->sum(fn (HelpGuide $guide) => $this->saveFiles($guide, rtrim($folder, '/')));
        $this->info("{$saved} videos and documents saved.");

        return self::SUCCESS;
    }

    /**
     * Copy the guide's files from `$folder` to the private disk and keep their links.
     */
    private function saveFiles(HelpGuide $guide, string $folder): int
    {
        $saved = 0;

        foreach (HelpFile::LOCALES as $locale) {
            foreach (self::TYPES as $kind => $extension) {
                $name = "{$guide->key}-{$locale}";

                if (! File::exists("{$folder}/{$name}.{$extension}")) {
                    continue;
                }

                $isVideo = $kind === 'video';
                $times = $isVideo && File::exists("{$folder}/{$name}.json") ? File::json("{$folder}/{$name}.json") : [];
                $file = $guide->files()->firstOrNew(['kind' => $kind, 'locale' => $locale]);

                $file->fill([
                    'link' => HelpFile::linkTo("{$name}.{$extension}"),
                    'path' => $this->keep("{$folder}/{$name}.{$extension}"),
                    'poster_path' => $isVideo ? $this->keep("{$folder}/{$name}.webp") : null,
                    'captions_path' => $isVideo ? $this->keep("{$folder}/{$name}.vtt") : null,
                    'duration_seconds' => isset($times['duration']) ? (int) round($times['duration']) : null,
                    'chapters' => $times['chapters'] ?? null,
                    'size' => File::size("{$folder}/{$name}.{$extension}"),
                ]);
                // Always moves updated_at, which the links carry so browsers fetch the new file.
                $file->updateTimestamps()->save();

                $saved++;
            }
        }

        return $saved;
    }

    /**
     * Copy one file to the private disk, if it is there, and say where it is kept.
     */
    private function keep(string $source): ?string
    {
        if (! File::exists($source)) {
            return null;
        }

        $path = HelpFile::FOLDER.'/'.basename($source);
        Storage::disk(HelpFile::DISK)->put($path, File::get($source));

        return $path;
    }
}
