<?php

namespace App\Models;

use Database\Factories\DemoRequestFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

/**
 * Someone who asked for a demo on the EstateCamp website: who they are,
 * how to reach them, how many rooms they run and what they want to see.
 * Platform admins follow it up from new, to contacted, to closed.
 */
#[Fillable(['name', 'email', 'phone', 'company', 'rooms', 'message'])]
class DemoRequest extends Model
{
    /** @use HasFactory<DemoRequestFactory> */
    use HasFactory;

    /**
     * How many rooms the person manages, as the website asks it.
     *
     * @var list<string>
     */
    public const ROOMS = ['up_to_50', '51_to_200', '201_to_500', 'over_500'];

    /**
     * Where a request stands with the team.
     *
     * @var list<string>
     */
    public const STATUSES = ['new', 'contacted', 'closed'];

    /**
     * The model's default values for attributes.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'status' => 'new',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'contacted_at' => 'datetime',
        ];
    }

    /**
     * Move the request to `$status`, noting when it was first contacted.
     */
    public function moveTo(string $status): void
    {
        $this->forceFill([
            'status' => $status,
            'contacted_at' => $status === 'new' ? null : ($this->contacted_at ?? now()),
        ])->save();
    }
}
