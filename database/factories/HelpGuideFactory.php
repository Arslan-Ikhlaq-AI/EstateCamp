<?php

namespace Database\Factories;

use App\Models\HelpGuide;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * The guide to one page of the app, open to everyone.
 *
 * @extends Factory<HelpGuide>
 */
class HelpGuideFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'key' => fake()->unique()->slug(2),
            'section' => 'overview',
            'access' => 'any',
            'routes' => [],
            'title' => ['en' => 'Rooms', 'ar' => 'الغرف'],
            'menu' => null,
            'summary' => ['en' => fake()->sentence(), 'ar' => 'كل الغرف في مكان واحد.'],
            'steps' => [['title' => ['en' => 'Search', 'ar' => 'البحث'], 'text' => ['en' => fake()->sentence(), 'ar' => 'اكتب رقم الغرفة.']]],
            'tips' => [],
        ];
    }
}
