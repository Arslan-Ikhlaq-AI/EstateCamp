<?php

namespace App\Mail;

use App\Models\SupportMessage;
use App\Models\SupportTicket;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

/**
 * Writes to a customer about their ticket: that it arrived, or with the
 * team's answer when there is one.
 */
class SupportTicketUpdated extends Mailable implements ShouldQueue
{
    use Queueable, SerializesModels;

    public function __construct(public SupportTicket $ticket, public ?SupportMessage $answer = null) {}

    /**
     * Get the message envelope.
     */
    public function envelope(): Envelope
    {
        return new Envelope(
            replyTo: [new Address(config('services.support.email'), config('app.name').' support')],
            subject: $this->answer
                ? "[{$this->ticket->number()}] We answered: {$this->ticket->subject}"
                : "[{$this->ticket->number()}] We got your message: {$this->ticket->subject}",
        );
    }

    /**
     * Get the message content definition.
     */
    public function content(): Content
    {
        return new Content(view: 'mail.support-ticket-updated', text: 'mail.support-ticket-updated-text');
    }
}
