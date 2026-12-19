<?php

namespace App\Mail;

use App\Models\SupportMessage;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

/**
 * Tells the EstateCamp team that a customer opened a ticket or wrote back
 * on one. Replying to the email writes to the customer directly.
 */
class SupportMessageReceived extends Mailable implements ShouldQueue
{
    use Queueable, SerializesModels;

    public function __construct(public SupportMessage $supportMessage) {}

    /**
     * Get the message envelope.
     */
    public function envelope(): Envelope
    {
        $ticket = $this->supportMessage->ticket;

        return new Envelope(
            replyTo: [new Address($ticket->user->email, $ticket->user->name)],
            subject: "[{$ticket->number()}] {$ticket->subject}",
        );
    }

    /**
     * Get the message content definition.
     */
    public function content(): Content
    {
        return new Content(
            view: 'mail.support-message-received',
            text: 'mail.support-message-received-text',
            with: ['ticket' => $this->supportMessage->ticket, 'files' => $this->supportMessage->attachments()->count()],
        );
    }
}
