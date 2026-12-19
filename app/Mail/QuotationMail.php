<?php

namespace App\Mail;

use App\Models\QuotationSend;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Attachment;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Storage;

/**
 * A quotation emailed to a landlord or a company. The email is the
 * quotation and nothing else: the company's template as it was edited (the
 * pictures of its pages, which every mail program shows alike, unlike a
 * template's own HTML), with no heading, greeting or number added. Under
 * it are the button and the link that open the PDF, and the PDF is
 * attached. It goes out in the company's name, and answers go to the user
 * who sent it. It is not queued: it is sent while the user waits, so they
 * are told at once when it could not be.
 */
class QuotationMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(public QuotationSend $quotationSend) {}

    /**
     * Get the message envelope.
     */
    public function envelope(): Envelope
    {
        $sender = $this->quotationSend->sender;

        return new Envelope(
            from: new Address(config('mail.from.address'), $this->quotationSend->company->name),
            replyTo: $sender ? [new Address($sender->email, $sender->name)] : [],
            subject: "{$this->quotationSend->name} · {$this->quotationSend->company->name}",
        );
    }

    /**
     * Get the message content definition.
     */
    public function content(): Content
    {
        return new Content(
            view: 'mail.quotation',
            text: 'mail.quotation-text',
            with: [
                'send' => $this->quotationSend,
                'pages' => collect($this->quotationSend->pageImagePaths())->map(fn (string $path): array => [
                    'name' => basename($path),
                    'data' => Storage::disk(QuotationSend::DISK)->get($path),
                ])->all(),
                'link' => $this->quotationSend->publicUrl(),
            ],
        );
    }

    /**
     * Get the attachments for the message.
     *
     * @return array<int, Attachment>
     */
    public function attachments(): array
    {
        return [
            Attachment::fromStorageDisk(QuotationSend::DISK, $this->quotationSend->pdf_path)->as($this->quotationSend->fileName())->withMime('application/pdf'),
        ];
    }
}
