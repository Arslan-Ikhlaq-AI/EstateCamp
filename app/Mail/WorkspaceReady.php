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
 * details, the plan it chose with when it starts and ends, and every
 * account created for it. Passwords are only included once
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
                'plan' => $this->planDetails(),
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

    /**
     * The plan the company chose at sign-up, or null for a company without
     * one. It starts the day the company registered, where it works, with
     * its free month, and runs to its last paid day, that day included. The
     * first payment is due the day after the free month.
     *
     * @return array{name: string, billing: string, price: string, units: string, startsOn: string, endsOn: string, freeUntil: ?string, firstPayment: ?string}|null
     */
    private function planDetails(): ?array
    {
        $company = $this->company;

        if ($company->plan === null || $company->plan_ends_on === null) {
            return null;
        }

        $isYearly = $company->billing_cycle === 'yearly';
        $freeUntil = $company->plan_free_until;

        return [
            'name' => $company->planName(),
            'billing' => $isYearly ? 'Yearly' : 'Monthly',
            'price' => 'AED '.number_format((int) $company->plan_price).($isYearly ? ' a year' : ' a month'),
            'units' => $company->unit_limit === null ? 'Any number' : 'Up to '.number_format($company->unit_limit),
            'startsOn' => ($company->created_at ?? now())->timezone($company->timezone ?: config('app.timezone'))->format('j M Y'),
            'endsOn' => $company->plan_ends_on->format('j M Y'),
            'freeUntil' => $freeUntil?->format('j M Y'),
            'firstPayment' => $freeUntil === null ? null : 'AED '.number_format((int) $company->plan_price).' on '.$freeUntil->addDay()->format('j M Y'),
        ];
    }
}
