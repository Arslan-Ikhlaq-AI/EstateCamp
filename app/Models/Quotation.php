<?php

namespace App\Models;

use App\Models\Concerns\HasDocumentNumber;
use App\Models\Concerns\KeepsSafeHtml;
use Database\Factories\QuotationFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * A quotation a company writes for a landlord or a company: a copy of its
 * type's template, edited for whoever it is for (`content_html`). It is a
 * draft until it is sent. Sending keeps the page and its PDF exactly as
 * they went out (a QuotationSend), so the quotation can be changed and
 * sent again while every version that went out stays on record. Who it is
 * for may be a landlord or client on file, or just a name typed in.
 */
#[Fillable([
    'name',
    'recipient_kind',
    'landlord_id',
    'client_id',
    'recipient_name',
    'recipient_phone',
    'recipient_email',
    'content_html',
])]
class Quotation extends Model
{
    /** @use HasFactory<QuotationFactory> */
    use HasDocumentNumber, HasFactory, KeepsSafeHtml, SoftDeletes;

    public const NUMBER_PREFIX = 'QT';

    public const NUMBER_COLUMN = 'quotation_number';

    /**
     * Still being written, or sent at least once.
     *
     * @var list<string>
     */
    public const STATUSES = ['draft', 'sent'];

    /**
     * Who a quotation goes to.
     *
     * @var list<string>
     */
    public const RECIPIENT_KINDS = ['landlord', 'company'];

    /**
     * The model's default values for attributes.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'status' => 'draft',
        'recipient_kind' => 'company',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'last_sent_at' => 'datetime',
        ];
    }

    /**
     * The quotation's page, kept without anything that could run.
     *
     * @return Attribute<string, string>
     */
    protected function contentHtml(): Attribute
    {
        return Attribute::make(set: fn (string $html): string => self::safeHtml($html));
    }

    /**
     * Whether it has gone out at least once; a sent quotation is never deleted.
     */
    public function wasSent(): bool
    {
        return $this->status === 'sent';
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * The type it was written from, even one deleted since.
     *
     * @return BelongsTo<QuotationType, $this>
     */
    public function type(): BelongsTo
    {
        return $this->belongsTo(QuotationType::class, 'quotation_type_id')->withTrashed();
    }

    /**
     * The landlord on file it is for, if one was picked.
     *
     * @return BelongsTo<Landlord, $this>
     */
    public function landlord(): BelongsTo
    {
        return $this->belongsTo(Landlord::class);
    }

    /**
     * The client company on file it is for, if one was picked.
     *
     * @return BelongsTo<Client, $this>
     */
    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    /**
     * Who wrote it.
     *
     * @return BelongsTo<User, $this>
     */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * Every time it was sent, latest first.
     *
     * @return HasMany<QuotationSend, $this>
     */
    public function sends(): HasMany
    {
        return $this->hasMany(QuotationSend::class)->orderByDesc('id');
    }
}
