<?php

namespace Database\Factories;

use App\Models\HelpFile;
use App\Models\HelpGuide;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * A guide's English video; its file is not on the disk.
 *
 * @extends Factory<HelpFile>
 */
class HelpFileFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'help_guide_id' => HelpGuide::factory(),
            'kind' => 'video',
            'locale' => 'en',
            'path' => fn () => HelpFile::FOLDER.'/'.fake()->unique()->slug(2).'-en.mp4',
            'link' => fn (array $attributes) => HelpFile::linkTo(basename($attributes['path'])),
            'duration_seconds' => 60,
            'size' => 1024,
        ];
    }
}
