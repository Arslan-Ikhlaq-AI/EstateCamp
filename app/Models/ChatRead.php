<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * How far one person has read in a conversation of the team chat: the last
 * message they saw.
 */
#[Fillable(['user_id'])]
class ChatRead extends Model
{
    /**
     * The model's default values for attributes.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'last_read_message_id' => 0,
    ];
}
