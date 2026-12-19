<?php

namespace App\Models;

use Database\Factories\HelpGuideFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

/**
 * How to use one page of the app, step by step, in English and Arabic, with
 * its video and its printable document (see HelpFile). It is offered only
 * to those who may open the page it explains. The wording is kept in
 * resources/help/guides.json and saved here by `php artisan help:sync`.
 */
#[Fillable(['key', 'section', 'access', 'routes', 'title', 'menu', 'summary', 'steps', 'tips', 'sort_order'])]
class HelpGuide extends Model
{
    /** @use HasFactory<HelpGuideFactory> */
    use HasFactory;

    /**
     * The guide to the whole app, offered on pages without one of their own.
     */
    public const GETTING_STARTED = 'getting-started';

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'routes' => 'array',
            'title' => 'array',
            'menu' => 'array',
            'summary' => 'array',
            'steps' => 'array',
            'tips' => 'array',
        ];
    }

    /**
     * Guides are opened by their key, such as /help/guides/rooms.
     */
    public function getRouteKeyName(): string
    {
        return 'key';
    }

    /**
     * Its video and document in each language.
     *
     * @return HasMany<HelpFile, $this>
     */
    public function files(): HasMany
    {
        return $this->hasMany(HelpFile::class);
    }

    /**
     * Whether `$user` may open the page this guide explains, and so the guide.
     */
    public function isFor(User $user): bool
    {
        return match ($this->access) {
            'any' => true,
            'self' => $user->staffMember !== null,
            'admin' => (bool) $user->is_admin,
            default => $user->hasPermission($this->access),
        };
    }

    /**
     * The guide to the page on route `$name`, or to the whole app when the
     * page has none. A route named in full wins over a "*" pattern.
     */
    public static function forRoute(?string $name, User $user): ?self
    {
        $guides = self::query()
            ->orderBy('sort_order')
            ->get(['id', 'key', 'access', 'routes', 'title'])
            ->filter(fn (self $guide) => $guide->isFor($user));

        return $guides->first(fn (self $guide) => in_array($name, $guide->routes, true))
            ?? $guides->first(fn (self $guide) => $name !== null && Str::is($guide->routes, $name))
            ?? $guides->firstWhere('key', self::GETTING_STARTED);
    }

    /**
     * Its videos and documents by kind and language, as the pages show them.
     *
     * @return array<string, array<string, array{link: string, poster: ?string, captions: ?string, duration: ?int, chapters: list<float>}>>
     */
    public function filesByKind(): array
    {
        return $this->files
            ->groupBy('kind')
            ->map(fn ($files) => $files->mapWithKeys(fn (HelpFile $file) => [$file->locale => $file->details()])->all())
            ->all();
    }
}
