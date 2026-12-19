<?php

namespace Database\Factories;

use App\Models\SupportAttachment;
use App\Models\SupportMessage;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * A photo of the screen; its file is not on the disk.
 *
 * @extends Factory<SupportAttachment>
 */
class SupportAttachmentFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'support_message_id' => SupportMessage::factory(),
            'path' => fn () => SupportAttachment::FOLDER.'/'.fake()->uuid().'.jpg',
            'name' => 'screen.jpg',
            'mime_type' => 'image/jpeg',
            'size' => 1024,
        ];
    }
}
