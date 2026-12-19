<?php

namespace App\Models;

use Database\Factories\QuotationSendFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * One time a quotation was sent: to whom, by WhatsApp, email or both, by
 * which user, and the quotation exactly as it went out, as its page
 * (`snapshot_html`) and its PDF. This is the quotation the customer holds,
 * and it never changes, whatever is done to the quotation afterwards. The
 * customer opens the PDF with a link carrying `token`, without signing in;
 * each opening is counted. One sent by email also keeps the pictures of
 * its pages, which the email shows in its body, in a folder named after
 * the PDF. By WhatsApp it either went into the chat by itself, from the
 * company's connected number (`whatsapp_message_id` is then the id
 * WhatsApp gave it), or as a link the user sent from their own WhatsApp.
 */
#[Fillable([
    'name',
    'recipient_kind',
    'recipient_name',
    'recipient_phone',
    'recipient_email',
    'by_whatsapp',
    'by_email',
    'message',
    'snapshot_html',
    'pdf_path',
    'pages',
])]
class QuotationSend extends Model
{
    /** @use HasFactory<QuotationSendFactory> */
    use HasFactory;

    /**
     * The private disk and folder holding the PDFs and the pictures put into quotations.
     */
    public const DISK = 'local';

    public const FOLDER = 'quotations';

    /**
     * The largest PDF a quotation may be, in kilobytes.
     */
    public const MAX_PDF_KB = 20480;

    /**
     * The most pages an email shows in its body; a longer quotation goes on in the attached PDF.
     */
    public const MAX_EMAIL_PAGES = 10;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'by_whatsapp' => 'boolean',
            'by_email' => 'boolean',
            'first_opened_at' => 'datetime',
            'last_opened_at' => 'datetime',
        ];
    }

    /**
     * A phone number as WhatsApp takes it: digits only, starting with the
     * country code. Null for a number written without one (starting with a
     * single 0) or too short or long to be a phone number.
     */
    public static function whatsappNumber(?string $phone): ?string
    {
        $digits = preg_replace('/\D+/', '', (string) $phone);
        $digits = str_starts_with($digits, '00') ? substr($digits, 2) : $digits;

        return strlen($digits) >= 8 && strlen($digits) <= 15 && ! str_starts_with($digits, '0') ? $digits : null;
    }

    /**
     * A link nobody can guess, for the customer to open the PDF with.
     */
    public static function newToken(): string
    {
        return Str::random(40);
    }

    /**
     * The link the customer opens the PDF with, without signing in.
     */
    public function publicUrl(): string
    {
        return route('quotations.public', $this->token);
    }

    /**
     * The link that opens WhatsApp on a chat with the customer, the message
     * and the PDF's link already written, ready to be sent. None for a
     * quotation WhatsApp already delivered from the company's own number.
     */
    public function whatsappUrl(): ?string
    {
        $number = $this->by_whatsapp && $this->whatsapp_message_id === null ? self::whatsappNumber($this->recipient_phone) : null;

        return $number === null ? null : "https://wa.me/{$number}?text=".rawurlencode(trim("{$this->message}\n\n{$this->publicUrl()}"));
    }

    /**
     * The name the PDF is downloaded and attached under.
     */
    public function fileName(): string
    {
        return $this->quotation->quotation_number.rtrim('-'.Str::slug($this->name), '-').'.pdf';
    }

    /**
     * The folder holding the pictures of the pages of a PDF kept at `$pdfPath`.
     */
    public static function pageImageFolder(string $pdfPath): string
    {
        return Str::beforeLast($pdfPath, '.pdf').'-pages';
    }

    /**
     * The pictures of the quotation's pages as they went out, first page
     * first; none for a quotation that only went by WhatsApp.
     *
     * @return list<string>
     */
    public function pageImagePaths(): array
    {
        $paths = Storage::disk(self::DISK)->files(self::pageImageFolder($this->pdf_path));
        sort($paths);

        return $paths;
    }

    /**
     * Count the customer opening the PDF.
     */
    public function recordOpening(): void
    {
        $this->forceFill([
            'open_count' => $this->open_count + 1,
            'first_opened_at' => $this->first_opened_at ?? now(),
            'last_opened_at' => now(),
        ])->save();
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * The quotation that was sent, even one deleted since.
     *
     * @return BelongsTo<Quotation, $this>
     */
    public function quotation(): BelongsTo
    {
        return $this->belongsTo(Quotation::class)->withTrashed();
    }

    /**
     * Who sent it.
     *
     * @return BelongsTo<User, $this>
     */
    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sent_by');
    }
}
