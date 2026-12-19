<?php

use App\Mail\SupportMessageReceived;
use App\Mail\SupportTicketUpdated;
use App\Models\Company;
use App\Models\SupportAttachment;
use App\Models\SupportTicket;
use App\Models\User;
use App\Models\UserRole;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function () {
    Mail::fake();
    Storage::fake('local');
    config()->set('services.support.email', 'support@estatecamp.test');
});

test('opens a ticket with a photo, and emails the team and the user', function () {
    $user = User::factory()->create(['company_id' => Company::factory(), 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id]);

    $this->actingAs($user)->post(route('support.store'), [
        'category' => 'problem',
        'subject' => 'Cannot save & close',
        'body' => 'The page stays on Saving.',
        'page' => '/contracts/create',
        'files' => [UploadedFile::fake()->image('screen.jpg')],
    ])->assertRedirect(route('support.show', SupportTicket::sole()));

    $ticket = SupportTicket::sole();
    $message = $ticket->messages()->sole();

    expect($ticket->only(['user_id', 'company_id', 'status', 'page']))->toBe(['user_id' => $user->id, 'company_id' => $user->company_id, 'status' => 'open', 'page' => '/contracts/create'])
        ->and($message->is_from_team)->toBeFalse();
    Storage::disk('local')->assertExists($message->attachments()->sole()->path);

    Mail::assertQueued(SupportMessageReceived::class, fn (SupportMessageReceived $mail) => $mail->hasTo('support@estatecamp.test')
        && $mail->hasReplyTo($user->email)
        && $mail->hasSubject("[{$ticket->number()}] Cannot save & close")
        && str_contains($mail->render(), 'The page stays on Saving.'));
    Mail::assertQueued(SupportTicketUpdated::class, fn (SupportTicketUpdated $mail) => $mail->hasTo($user->email) && str_contains($mail->render(), 'We got your message'));
});

test('refuses an empty ticket and files that are not photos or PDFs', function () {
    $this->actingAs(User::factory()->create())
        ->post(route('support.store'), ['category' => 'gossip', 'files' => [UploadedFile::fake()->create('run.exe', 10)]])
        ->assertSessionHasErrors(['category', 'subject', 'body', 'files.0']);

    expect(SupportTicket::count())->toBe(0);
    Mail::assertNothingOutgoing();
});

test('keeps a ticket and its files between its user and the team', function () {
    $ticket = SupportTicket::factory()->create();
    $file = SupportAttachment::factory()->create(['support_message_id' => $ticket->addMessage($ticket->user, 'Help')->id]);
    Storage::disk('local')->put($file->path, 'photo');
    $colleague = User::factory()->create(['company_id' => $ticket->user->company_id]);

    $this->actingAs($colleague)->get(route('support.show', $ticket))->assertNotFound();
    $this->actingAs($colleague)->post(route('support.reply', $ticket), ['body' => 'Hi'])->assertNotFound();
    $this->actingAs($colleague)->post(route('support.resolve', $ticket))->assertNotFound();
    $this->actingAs($colleague)->get(route('support.attachment', $file))->assertNotFound();
    $this->actingAs($colleague)->get(route('admin.support-tickets.show', $ticket))->assertForbidden();
    $this->actingAs($colleague)->post(route('admin.support-tickets.reply', $ticket), ['body' => 'Hi'])->assertForbidden();

    $this->actingAs($ticket->user)->get(route('support.attachment', $file))->assertOk();
    $this->actingAs(User::factory()->admin()->create())->get(route('support.attachment', $file))->assertOk();
});

test('tells the user of the team’s answer until they read it, and opens the ticket again when they write back', function () {
    $ticket = SupportTicket::factory()->create();
    $admin = User::factory()->admin()->create();

    $this->actingAs($admin)->get(route('admin.support-tickets.index'))->assertInertia(fn (Assert $page) => $page
        ->component('Admin/SupportTickets')
        ->where('counts.open', 1)
        ->where('notifications.0.type', 'support_waiting')
    );
    $this->actingAs($admin)->post(route('admin.support-tickets.reply', $ticket), ['body' => 'Please refresh the page.'])->assertRedirect();

    Mail::assertQueued(SupportTicketUpdated::class, fn (SupportTicketUpdated $mail) => $mail->hasTo($ticket->user->email) && str_contains($mail->render(), 'Please refresh the page.'));
    expect($ticket->refresh()->status)->toBe('answered')->and($ticket->hasNews())->toBeTrue();

    $this->actingAs($ticket->user)->get(route('help'))->assertInertia(fn (Assert $page) => $page
        ->where('notifications.0.type', 'support_answered')
        ->where('tickets.0.hasNews', true)
    );
    $this->get(route('support.show', $ticket))->assertInertia(fn (Assert $page) => $page
        ->component('Help/TicketShow')
        ->where('ticket.messages.0.isFromTeam', true)
        ->where('notifications', [])
    );

    $this->post(route('support.resolve', $ticket))->assertRedirect();
    expect($ticket->refresh()->status)->toBe('resolved');

    $this->post(route('support.reply', $ticket), ['body' => 'It happened again.'])->assertRedirect();
    expect($ticket->refresh()->status)->toBe('open')->and($ticket->resolved_at)->toBeNull();
});
