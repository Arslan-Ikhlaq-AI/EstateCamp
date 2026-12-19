<?php

use App\Mail\ContractEndingMail;
use App\Models\Client;
use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\ContractNotice;
use App\Models\User;
use App\Models\UserRole;
use Illuminate\Support\Facades\Mail;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    Mail::fake();
    $this->travelTo(now()->setDate(2026, 10, 1)->setTime(10, 0));

    $this->company = Company::factory()->create(['name' => 'Horizon Camps', 'email' => 'office@horizon.example', 'default_currency' => 'AED']);
    $this->admin = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id]);
    $this->client = Client::factory()->create(['company_id' => $this->company->id, 'name' => 'Bluewave Logistics', 'email' => 'daniel@bluewave.example']);
    $this->contract = Contract::factory()->active()->create(['client_id' => $this->client->id, 'end_date' => '2026-12-31']);
    ContractLine::factory()->create(['contract_id' => $this->contract->id, 'monthly_rate' => 2500]);
});

test('emails the client about a contract finishing soon, in the company’s name with both buttons', function () {
    $this->actingAs($this->admin)
        ->post(route('contracts.notices.store', $this->contract), ['email' => 'daniel@bluewave.example'])
        ->assertSessionHasNoErrors()
        ->assertSessionHas('success');

    $notice = ContractNotice::sole();

    Mail::assertSent(ContractEndingMail::class, function (ContractEndingMail $mail) use ($notice) {
        $mail->assertFrom(config('mail.from.address'), 'Horizon Camps');
        $mail->assertHasReplyTo('office@horizon.example');
        $mail->assertSeeInOrderInHtml(['31 December 2026', '91 days left', $this->contract->contract_number, 'Bluewave Logistics', 'AED 2,500']);
        $mail->assertSeeInHtml($notice->answerUrl('continue'));
        $mail->assertSeeInHtml($notice->answerUrl('terminate'));
        $mail->assertSeeInText($notice->answerUrl('terminate'));

        return $mail->hasTo('daniel@bluewave.example');
    });

    $this->actingAs($this->admin)->get(route('contracts.index'))
        ->assertInertia(fn (Assert $page) => $page->where('contracts.data.0.notice.canSend', true)->where('contracts.data.0.notice.latest.status', 'sent'));
});

test('keeps the address for a client who had none', function () {
    $this->client->update(['email' => null]);

    $this->actingAs($this->admin)->post(route('contracts.notices.store', $this->contract), ['email' => 'new@bluewave.example'])->assertSessionHasNoErrors();

    expect($this->client->fresh()->email)->toBe('new@bluewave.example');
});

test('is only for running contracts within 100 days of their end', function (array $changes) {
    $this->contract->forceFill($changes)->save();

    $this->actingAs($this->admin)
        ->post(route('contracts.notices.store', $this->contract), ['email' => 'daniel@bluewave.example'])
        ->assertSessionHasErrors('email');

    Mail::assertNothingSent();
})->with([
    '101 days left' => [['end_date' => '2027-01-10']],
    'already terminated' => [['status' => 'terminated', 'terminated_on' => '2026-09-30']],
]);

test('does not send for another company’s contract', function () {
    $stranger = User::factory()->create(['company_id' => Company::factory()->create()->id, 'user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id]);

    $this->actingAs($stranger)->post(route('contracts.notices.store', $this->contract), ['email' => 'daniel@bluewave.example'])->assertNotFound();

    Mail::assertNothingSent();
});

test('keeps the client’s first answer and leaves the contract running', function (string $answer) {
    $notice = ContractNotice::factory()->create(['contract_id' => $this->contract->id]);

    // Opening the link, as a mail scanner would, answers nothing.
    $this->get($notice->answerUrl($answer))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component('ContractNotices/Answer')->where('state', 'open')->where('choice', $answer)->where('contract.monthlyRent', 'AED 2,500'));
    expect($notice->fresh()->answer)->toBeNull();

    $this->post(route('contract-notices.store', $notice->token), ['answer' => $answer, 'note' => 'Please call me'])->assertRedirect($notice->answerUrl());
    $this->post(route('contract-notices.store', $notice->token), ['answer' => $answer === 'continue' ? 'terminate' : 'continue']);

    expect($notice->fresh())->answer->toBe($answer)->answer_note->toBe('Please call me')->answered_at->not->toBeNull()
        ->and($this->contract->fresh()->status)->toBe('active');

    $this->get($notice->answerUrl())->assertInertia(fn (Assert $page) => $page->where('state', 'answered')->where('answer', $answer));
    $this->actingAs($this->admin)->get(route('contracts.show', $this->contract))
        ->assertInertia(fn (Assert $page) => $page->where('contract.notice.latest.status', $answer)->where('contract.notice.latest.note', 'Please call me'));
})->with(ContractNotice::ANSWERS);

test('closes the link once the contract changed or a newer email went to another address', function () {
    $old = ContractNotice::factory()->create(['contract_id' => $this->contract->id, 'recipient_email' => 'wrong@address.example']);
    $first = ContractNotice::factory()->create(['contract_id' => $this->contract->id]);
    $latest = ContractNotice::factory()->create(['contract_id' => $this->contract->id]);

    $this->get($old->answerUrl())->assertInertia(fn (Assert $page) => $page->where('state', 'closed'));
    $this->post(route('contract-notices.store', $old->token), ['answer' => 'terminate']);
    expect($old->fresh()->answer)->toBeNull();

    $this->get($first->answerUrl('continue'))->assertRedirect($latest->answerUrl('continue'));

    $this->contract->update(['end_date' => '2027-12-31']);
    $this->get($latest->answerUrl())->assertInertia(fn (Assert $page) => $page->where('state', 'closed'));
});

test('gives staff the client’s link to send themselves, without an email', function () {
    $copy = fn () => $this->actingAs($this->admin)->postJson(route('contracts.notices.link', $this->contract))->assertOk()->json('url');

    $url = $copy();
    $notice = ContractNotice::sole();

    expect($url)->toBe($notice->answerUrl())
        ->and($copy())->toBe($url)
        ->and(ContractNotice::count())->toBe(1);
    Mail::assertNothingSent();
    $this->get(route('contracts.index'))->assertInertia(fn (Assert $page) => $page->where('contracts.data.0.notice.latest.status', 'link'));

    // An email sent afterwards does not close the link the client already has.
    $this->post(route('contracts.notices.store', $this->contract), ['email' => 'daniel@bluewave.example'])->assertSessionHasNoErrors();
    $emailed = $this->contract->latestNotice()->first();
    $this->get($url)->assertRedirect($emailed->answerUrl());
    expect($copy())->toBe($emailed->answerUrl());
});

test('gives no link for a contract not finishing soon or of another company', function () {
    $stranger = User::factory()->create(['company_id' => Company::factory()->create()->id, 'user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id]);
    $this->actingAs($stranger)->postJson(route('contracts.notices.link', $this->contract))->assertNotFound();

    $this->contract->update(['end_date' => '2027-01-10']);
    $this->actingAs($this->admin)->postJson(route('contracts.notices.link', $this->contract))->assertUnprocessable();

    expect(ContractNotice::count())->toBe(0);
});

test('keeps the answer staff write down for the client, once', function () {
    $notice = ContractNotice::factory()->create(['contract_id' => $this->contract->id]);
    $record = fn (string $answer) => $this->actingAs($this->admin)->post(route('contracts.notices.answer', $this->contract), ['answer' => $answer, 'note' => 'Told us by phone']);

    $record('terminate')->assertSessionHasNoErrors()->assertSessionHas('success');
    $record('continue')->assertSessionHasErrors('answer');

    expect(ContractNotice::sole())->answer->toBe('terminate')->answer_note->toBe('Told us by phone')->answered_by->toBe($this->admin->id)
        ->and($this->contract->fresh()->status)->toBe('active');
    $this->get(route('contracts.show', $this->contract))
        ->assertInertia(fn (Assert $page) => $page->where('contract.notice.latest.status', 'terminate')->where('contract.notice.latest.recordedBy', $this->admin->name));
    $this->get($notice->answerUrl())->assertInertia(fn (Assert $page) => $page->where('state', 'answered')->where('isRecordedByStaff', true));
});

test('staff can write down the answer before anything was sent, only for their own contracts', function () {
    $stranger = User::factory()->create(['company_id' => Company::factory()->create()->id, 'user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id]);
    $this->actingAs($stranger)->post(route('contracts.notices.answer', $this->contract), ['answer' => 'continue'])->assertNotFound();
    expect(ContractNotice::count())->toBe(0);

    $this->actingAs($this->admin)->post(route('contracts.notices.answer', $this->contract), ['answer' => 'continue'])->assertSessionHasNoErrors();
    expect(ContractNotice::sole())->answer->toBe('continue')->recipient_email->toBeNull();
    Mail::assertNothingSent();
});
