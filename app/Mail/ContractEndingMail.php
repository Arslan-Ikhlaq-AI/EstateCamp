<?php

namespace App\Mail;

use App\Models\ContractNotice;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Tells a client that their contract is about to finish, with its details
 * and two buttons: continue or terminate. It goes out in the company's
 * name and under its logo, and answers written back go to the company's
 * own address. It is not queued: it is sent while the user waits, so they
 * are told at once when it could not be.
 */
class ContractEndingMail extends Mailable
{
    use Queueable, SerializesModels;

    /**
     * The logo files every mail program can show.
     */
    private const LOGO_TYPES = ['png', 'jpg', 'jpeg', 'gif'];

    public function __construct(public ContractNotice $notice) {}

    /**
     * Get the message envelope.
     */
    public function envelope(): Envelope
    {
        $company = $this->notice->company;
        $sender = $this->notice->sender;
        $summary = $this->notice->contractSummary();
        $replyTo = match (true) {
            filled($company->email) => [new Address($company->email, $company->name)],
            $sender !== null => [new Address($sender->email, $sender->name)],
            default => [],
        };

        return new Envelope(
            from: new Address(config('mail.from.address'), $company->name),
            replyTo: $replyTo,
            subject: "Your contract {$summary['number']} ends on {$summary['end']} · {$company->name}",
        );
    }

    /**
     * Get the message content definition.
     */
    public function content(): Content
    {
        $company = $this->notice->company;

        return new Content(
            view: 'mail.contract-ending',
            text: 'mail.contract-ending-text',
            with: [
                'company' => $company,
                'contract' => $this->notice->contractSummary(),
                'logoPath' => $this->logoPath(),
                'address' => collect([$company->address_line_1, $company->address_line_2, $company->city])->filter()->implode(', '),
                'continueUrl' => $this->notice->answerUrl('continue'),
                'terminateUrl' => $this->notice->answerUrl('terminate'),
            ],
        );
    }

    /**
     * The company's logo file, put inside the email so it always shows.
     * Null without one, or when it is a kind mail programs do not show.
     */
    private function logoPath(): ?string
    {
        $logo = (string) $this->notice->company->logo_url;
        $file = Str::after($logo, '/storage/');

        return str_starts_with($logo, '/storage/')
            && in_array(strtolower(pathinfo($file, PATHINFO_EXTENSION)), self::LOGO_TYPES, true)
            && Storage::disk('public')->exists($file)
                ? Storage::disk('public')->path($file)
                : null;
    }
}
