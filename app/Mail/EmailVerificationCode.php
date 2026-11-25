<?php

namespace App\Mail;

use App\Http\Controllers\OnboardingEmailCodeController;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/**
 * The code that proves an email while a company signs up. Never queued, so
 * the code is not stored on its way out.
 */
class EmailVerificationCode extends Mailable
{
    public function __construct(public string $code) {}

    /**
     * Get the message envelope.
     */
    public function envelope(): Envelope
    {
        return new Envelope(
            subject: "{$this->code} is your ".config('app.name').' verification code',
        );
    }

    /**
     * Get the message content definition.
     */
    public function content(): Content
    {
        return new Content(
            view: 'mail.email-verification-code',
            text: 'mail.email-verification-code-text',
            with: ['minutes' => OnboardingEmailCodeController::CODE_MINUTES],
        );
    }
}
