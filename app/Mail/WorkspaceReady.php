<?php

namespace App\Mail;

use App\Models\Company;
use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

/**
 * Thanks a company for registering, at the company's own address: its
 * details and every account created for it. Passwords are only included once
 * that address was verified, and the email is encrypted while it waits on the
 * queue, so none is stored in plain text.
 */
class WorkspaceReady extends Mailable implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable, SerializesModels;

    /**
     * @param  array<int, array{password: string, isGenerated: bool}>  $passwords  by user id; empty to send none
     */
    public function __construct(public Company $company, public array $passwords = []) {}

    /**
     * Get the message envelope.
     */
    public function envelope(): Envelope
    {
        return new Envelope(
            subject: 'Thank you for registering with '.config('app.name').", {$this->company->name}",
        );
    }

    /**
     * Get the message content definition.
     */
    public function content(): Content
    {
        return new Content(
            view: 'mail.workspace-ready',
            text: 'mail.workspace-ready-text',
            with: [
                'users' => $this->company->users()->with('role')->orderBy('id')->get()->map(fn (User $user) => [
                    'name' => $user->name,
                    'email' => $user->email,
                    'role' => $user->role?->name,
                    'password' => $this->passwords[$user->id]['password'] ?? null,
                    'isGenerated' => $this->passwords[$user->id]['isGenerated'] ?? false,
                ]),
            ],
        );
    }
}
