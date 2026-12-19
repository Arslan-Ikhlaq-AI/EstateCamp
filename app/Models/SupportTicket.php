<?php

namespace App\Models;

use Database\Factories\SupportTicketFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

/**
 * Something a user asks the EstateCamp team: a problem, a question or an
 * idea, and the messages about it. It is open while it waits for the team,
 * answered once they replied, and resolved when either side closes it;
 * writing again opens it again. Only the user who wrote it and the
 * platform's admins may read it.
 */
#[Fillable(['category', 'subject', 'page'])]
class SupportTicket extends Model
{
    /** @use HasFactory<SupportTicketFactory> */
    use HasFactory;

    /**
     * What a ticket is about.
     *
     * @var list<string>
     */
    public const CATEGORIES = ['problem', 'question', 'billing', 'idea', 'other'];

    /**
     * Waiting for the team, answered by the team, or closed.
     *
     * @var list<string>
     */
    public const STATUSES = ['open', 'answered', 'resolved'];

    /**
     * The model's default values for attributes.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'status' => 'open',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'last_message_at' => 'datetime',
            'seen_by_user_at' => 'datetime',
            'resolved_at' => 'datetime',
        ];
    }

    /**
     * What people call the ticket, such as TK-00042.
     */
    public function number(): string
    {
        return sprintf('TK-%05d', $this->id);
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * Who wrote it.
     *
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Everything said about it, oldest first.
     *
     * @return HasMany<SupportMessage, $this>
     */
    public function messages(): HasMany
    {
        return $this->hasMany(SupportMessage::class)->orderBy('id');
    }

    /**
     * Add what `$author` wrote, with the files sent along, and move the
     * ticket to whoever answers next.
     *
     * @param  array<int, UploadedFile>  $files
     */
    public function addMessage(User $author, string $body, array $files = [], bool $isFromTeam = false): SupportMessage
    {
        return DB::transaction(function () use ($author, $body, $files, $isFromTeam): SupportMessage {
            $message = $this->messages()->make(['body' => $body]);
            $message->forceFill(['user_id' => $author->id, 'is_from_team' => $isFromTeam])->save();

            foreach ($files as $file) {
                $message->attachments()->create([
                    'path' => $file->store(SupportAttachment::FOLDER."/{$this->id}", SupportAttachment::DISK),
                    'name' => $file->getClientOriginalName(),
                    'mime_type' => $file->getMimeType() ?? 'application/octet-stream',
                    'size' => $file->getSize(),
                ]);
            }

            $this->forceFill([
                'status' => $isFromTeam ? 'answered' : 'open',
                'last_message_at' => now(),
                'resolved_at' => null,
                // A new answer is news to its user until they open the ticket.
                'seen_by_user_at' => $isFromTeam ? null : now(),
            ])->save();

            return $message;
        });
    }

    /**
     * Move the ticket to `$status`, noting when it was resolved.
     */
    public function moveTo(string $status): void
    {
        $this->forceFill([
            'status' => $status,
            'resolved_at' => $status === 'resolved' ? now() : null,
        ])->save();
    }

    /**
     * Whether the team wrote something its user has not opened yet.
     */
    public function hasNews(): bool
    {
        return $this->status === 'answered' && $this->seen_by_user_at === null;
    }
}
