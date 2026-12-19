<?php

namespace App\Models;

use Database\Factories\HelpFileFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A help guide's video or printable document in one language: the link that
 * opens it, and where the file, its cover picture and its captions are kept
 * on the private disk.
 */
#[Fillable(['kind', 'locale', 'link', 'path', 'poster_path', 'captions_path', 'duration_seconds', 'chapters', 'size'])]
class HelpFile extends Model
{
    /** @use HasFactory<HelpFileFactory> */
    use HasFactory;

    public const KINDS = ['video', 'document'];

    public const LOCALES = ['en', 'ar'];

    /**
     * The disk and folder holding the files.
     */
    public const DISK = 'local';

    public const FOLDER = 'help';

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'chapters' => 'array',
        ];
    }

    /**
     * The link opening the file called `$name`.
     */
    public static function linkTo(string $name): string
    {
        return route('help.file', ['name' => $name], absolute: false);
    }

    /**
     * The row keeping the file called `$name`, be it the file itself, its cover or its captions.
     *
     * @param  Builder<HelpFile>  $query
     */
    #[Scope]
    protected function holding(Builder $query, string $name): void
    {
        $query->whereAny(['path', 'poster_path', 'captions_path'], self::FOLDER."/{$name}");
    }

    /**
     * @return BelongsTo<HelpGuide, $this>
     */
    public function guide(): BelongsTo
    {
        return $this->belongsTo(HelpGuide::class, 'help_guide_id');
    }

    /**
     * The links the player and the download button need.
     *
     * @return array{link: string, poster: ?string, captions: ?string, duration: ?int, chapters: list<float>}
     */
    public function details(): array
    {
        // A new file under the same name gets a new address, so browsers do not keep showing the old one.
        $address = fn (?string $path): ?string => $path ? self::linkTo(basename($path)).'?v='.$this->updated_at->timestamp : null;

        return [
            'link' => $address($this->path),
            'poster' => $address($this->poster_path),
            'captions' => $address($this->captions_path),
            'duration' => $this->duration_seconds,
            'chapters' => $this->chapters ?? [],
        ];
    }
}
