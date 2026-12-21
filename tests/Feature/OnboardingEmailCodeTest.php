<?php

use App\Http\Controllers\OnboardingEmailCodeController;
use App\Mail\AccountCredentials;
use App\Mail\EmailVerificationCode;
use App\Mail\WorkspaceReady;
use App\Models\Company;
use App\Models\User;
use App\Models\UserRole;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    config(['onboarding.require_email_code' => true]);
    Mail::fake();
});

/**
 * Send a code to `$email` and return it, as read from the email.
 */
function sendEmailCode(string $email = 'layla@atlasliving.test'): string
{
    test()->postJson(route('onboarding.email-code.store'), ['email' => $email])->assertOk();

    return Mail::sent(EmailVerificationCode::class, fn (EmailVerificationCode $mail) => $mail->hasTo(strtolower($email)))->last()->code;
}

/**
 * A code that is not `$code`.
 */
function wrongCode(string $code): string
{
    return $code === '000000' ? '111111' : '000000';
}

/**
 * Ask whether the company step lets its email through.
 */
function checkEmailVerified(array $input)
{
    return test()->withHeaders(['Precognition' => 'true', 'Precognition-Validate-Only' => 'email,email_verified'])
        ->postJson(route('onboarding.store'), $input);
}

test('lets a sign-up move forward only once the emailed code is entered', function () {
    $code = sendEmailCode('Layla@AtlasLiving.test');

    // Saying it is verified changes nothing: only the server decides.
    checkEmailVerified(['email' => 'layla@atlasliving.test', 'email_verified' => true])
        ->assertUnprocessable()
        ->assertOnlyJsonValidationErrors('email_verified');

    $this->postJson(route('onboarding.email-code.verify'), ['email' => 'layla@atlasliving.test', 'code' => $code])->assertOk();

    checkEmailVerified(['email' => 'Layla@AtlasLiving.test'])->assertSuccessfulPrecognition();

    // Another email has to be proved on its own.
    checkEmailVerified(['email' => 'someone.else@atlasliving.test'])->assertOnlyJsonValidationErrors('email_verified');

    // So does this one for another visitor.
    $this->flushSession();
    checkEmailVerified(['email' => 'layla@atlasliving.test'])->assertOnlyJsonValidationErrors('email_verified');
});

test('sends every account to the verified company email, and each user their own', function () {
    Storage::fake('public');
    // Someone with an account of their own can still be reached at the company's email.
    User::factory()->create(['email' => 'hello@atlasliving.test']);

    $code = sendEmailCode('hello@atlasliving.test');
    $this->postJson(route('onboarding.email-code.verify'), ['email' => 'hello@atlasliving.test', 'code' => $code])->assertOk();

    // The people signing in need no code of their own.
    $this->post(route('onboarding.store'), [
        'plan' => 'basic',
        'billing_cycle' => 'yearly',
        'name' => 'Atlas Living',
        'logo' => UploadedFile::fake()->image('logo.png', 256, 256),
        'email' => 'Hello@AtlasLiving.test',
        'phone' => '+971 4 555 0101',
        'country_code' => 'AE',
        'default_currency' => 'AED',
        'timezone' => 'Asia/Dubai',
        'admin_name' => 'Layla Haddad',
        'admin_email' => 'layla@atlasliving.test',
        'admin_password' => 'Layla&Passw0rd',
        'admin_password_confirmation' => 'Layla&Passw0rd',
        'team' => [['name' => 'Ravi Menon', 'email' => 'ravi@atlasliving.test', 'role' => UserRole::OFFICE_ADMIN, 'password' => '']],
        'terms' => true,
        'terms_version' => Company::TERMS_VERSION,
    ])->assertSessionHasNoErrors();

    $everyone = Mail::queued(WorkspaceReady::class)->sole();

    expect($everyone)->toBeInstanceOf(ShouldBeEncrypted::class)
        ->and($everyone->to)->toHaveCount(1)
        ->and($everyone->hasTo('hello@atlasliving.test'))->toBeTrue();

    $everyone->assertSeeInHtml('2 users have been created')->assertSeeInHtml('Temporary password')->assertSeeInHtml('Keep this email private');

    foreach (['layla@atlasliving.test', 'ravi@atlasliving.test'] as $email) {
        $own = Mail::queued(AccountCredentials::class, fn (AccountCredentials $mail) => $mail->hasTo($email))->sole();

        $everyone->assertSeeInHtml($email)->assertSeeInHtml($own->password)->assertSeeInText($own->password);
        $own->assertSeeInText($own->password);
    }
});

test('refuses to create the company while the email is not verified', function () {
    $this->post(route('onboarding.store'), ['email' => 'layla@atlasliving.test', 'email_verified' => '1'])
        ->assertSessionHasErrors('email_verified');
});

test('can be made optional until mail is delivered', function () {
    config(['onboarding.require_email_code' => false]);

    checkEmailVerified(['email' => 'layla@atlasliving.test'])->assertSuccessfulPrecognition();
});

test('refuses a wrong, expired or already used code', function () {
    $code = sendEmailCode();
    $verify = fn (string $code) => $this->postJson(route('onboarding.email-code.verify'), ['email' => 'layla@atlasliving.test', 'code' => $code]);

    $verify(wrongCode($code))->assertOnlyJsonValidationErrors('code');
    $verify('12ab')->assertOnlyJsonValidationErrors('code');

    $this->travel(OnboardingEmailCodeController::CODE_MINUTES + 1)->minutes();
    $verify($code)->assertOnlyJsonValidationErrors('code');

    $code = sendEmailCode();
    $verify($code)->assertOk();
    $verify($code)->assertOnlyJsonValidationErrors('code');
});

test('gives up on a code after five wrong guesses', function () {
    $code = sendEmailCode();
    $verify = fn (string $code) => $this->postJson(route('onboarding.email-code.verify'), ['email' => 'layla@atlasliving.test', 'code' => $code]);

    foreach (range(1, 5) as $guess) {
        $verify(wrongCode($code))->assertUnprocessable();
    }

    $verify($code)->assertOnlyJsonValidationErrors('code');
    checkEmailVerified(['email' => 'layla@atlasliving.test'])->assertOnlyJsonValidationErrors('email_verified');
});

test('sends another code only after a minute, and only the newest works', function () {
    $first = sendEmailCode();
    $this->postJson(route('onboarding.email-code.store'), ['email' => 'layla@atlasliving.test'])->assertTooManyRequests();

    $this->travel(61)->seconds();
    $second = sendEmailCode();

    if ($first !== $second) {
        $this->postJson(route('onboarding.email-code.verify'), ['email' => 'layla@atlasliving.test', 'code' => $first])->assertUnprocessable();
    }

    $this->postJson(route('onboarding.email-code.verify'), ['email' => 'layla@atlasliving.test', 'code' => $second])->assertOk();
});

test('sends no code to an email that is wrong', function (string $email) {
    $this->postJson(route('onboarding.email-code.store'), ['email' => $email])->assertOnlyJsonValidationErrors('email');

    Mail::assertNothingSent();
})->with(['not-an-email', '']);

test('emails the code in the subject, the page and the plain text', function () {
    (new EmailVerificationCode('042917'))
        ->assertHasSubject('042917 is your '.config('app.name').' verification code')
        ->assertSeeInHtml('042917')
        ->assertSeeInText('042917');
});
