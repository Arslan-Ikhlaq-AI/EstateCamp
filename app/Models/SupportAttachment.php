<?php

namespace App\Models;

use Database\Factories\SupportAttachmentFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A photo or PDF sent with a support message, kept on the private disk and
 * served only to the ticket's user and the platform's admins.
 */
#[Fillable(['path', 'name', 'mime_type', 'size'])]
class SupportAttachment extends Model
{
    /** @use HasFactory<SupportAttachmentFactory> */
    use HasFactory;

    /**
     * The disk and folder holding the files.
     */
    public const DISK = 'local';

    public const FOLDER = 'support';

    /**
     * The most files one message may carry.
     */
    public const MAX_PER_MESSAGE = 5;

    /**
     * @return BelongsTo<SupportMessage, $this>
     */
    public function message(): BelongsTo
    {
        return $this->belongsTo(SupportMessage::class, 'support_message_id');
    }
}
