<?php

use App\Mail\QuotationMail;
use App\Models\Company;
use App\Models\Landlord;
use App\Models\Quotation;
use App\Models\QuotationSend;
use App\Models\QuotationType;
use App\Models\User;
use App\Models\UserRole;
use App\Models\WhatsappAccount;
use Illuminate\Http\Client\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Mail\Mailables\Attachment;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;
use Symfony\Component\Mailer\Exception\TransportException;

beforeEach(function () {
    Mail::fake();
    Storage::fake('local');

    $this->company = Company::factory()->create(['name' => 'Horizon Camps']);
    $this->admin = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id]);
});

/**
 * What the editor posts to send a quotation: the page as edited, who it is
 * for, the PDF the browser made of it, and the picture of its page for the
 * body of the email.
 *
 * @param  array<string, mixed>  $changes
 * @return array<string, mixed>
 */
function quotationToSend(array $changes = []): array
{
    return [
        'name' => 'Rooms for 40 staff',
        'recipient_kind' => 'company',
        'recipient_name' => 'Bluewave Logistics',
        'recipient_phone' => '+971 50 123 4567',
        'recipient_email' => 'daniel@bluewave.example',
        'content_html' => '<!DOCTYPE html><html><head></head><body><h1>Rooms for Bluewave</h1></body></html>',
        'by_email' => true,
        'by_whatsapp' => false,
        'message' => 'Dear Daniel, our quotation is attached.',
        'pdf' => UploadedFile::fake()->create('quotation.pdf', 120, 'application/pdf'),
        'pages' => 2,
        'page_images' => [UploadedFile::fake()->image('page-1.jpg', 794, 1123), UploadedFile::fake()->image('page-2.jpg', 794, 400)],
        ...$changes,
    ];
}

test('adds a type of quotation with its template, kept exactly as it was written', function () {
    $template = '<!DOCTYPE html><html><head><style>h1 { color: #1e40af; }</style></head><body><h1>عرض سعر {{quotation_number}}</h1><p>For {{client_name}}</p></body></html>';

    $this->actingAs($this->admin)
        ->post(route('quotation-types.store'), ['name' => 'Room quotation', 'description' => 'Rooms for a company’s staff', 'template_html' => $template])
        ->assertRedirect(route('quotation-types.index'));

    $type = QuotationType::sole();

    expect($type->only(['company_id', 'name', 'created_by', 'template_html']))->toBe([
        'company_id' => $this->company->id,
        'name' => 'Room quotation',
        'created_by' => $this->admin->id,
        'template_html' => $template,
    ]);
});

test('takes everything that could run out of a template', function () {
    $this->actingAs($this->admin)->post(route('quotation-types.store'), [
        'name' => 'Lease offer',
        'template_html' => '<html><body><h1 onclick="steal()">Offer</h1><script>steal()</script><iframe src="https://evil.example"></iframe><a href="java script:steal()">Terms</a><p>Kept</p></body></html>',
    ]);

    expect(QuotationType::sole()->template_html)
        ->toContain('<h1>Offer</h1>')
        ->toContain('<p>Kept</p>')
        ->not->toContain('steal')
        ->not->toContain('iframe');
});

test('refuses a type without a template or with a name already used', function () {
    QuotationType::factory()->create(['company_id' => $this->company->id, 'name' => 'Room quotation']);

    $this->actingAs($this->admin)
        ->post(route('quotation-types.store'), ['name' => 'Room quotation', 'template_html' => ''])
        ->assertSessionHasErrors(['name', 'template_html']);

    expect(QuotationType::count())->toBe(1);
});

test('lets another company use the same type name', function () {
    QuotationType::factory()->create(['name' => 'Room quotation']);

    $this->actingAs($this->admin)
        ->post(route('quotation-types.store'), ['name' => 'Room quotation', 'template_html' => '<p>Ours</p>'])
        ->assertSessionHasNoErrors();
});

test('changes a type and deletes it, leaving the quotations written from it', function () {
    $type = QuotationType::factory()->create(['company_id' => $this->company->id]);
    $quotation = Quotation::factory()->create(['company_id' => $this->company->id, 'quotation_type_id' => $type->id]);

    $this->actingAs($this->admin)
        ->put(route('quotation-types.update', $type), ['name' => 'Staff rooms', 'template_html' => '<p>New template</p>'])
        ->assertRedirect(route('quotation-types.index'));
    $this->actingAs($this->admin)->delete(route('quotation-types.destroy', $type))->assertRedirect(route('quotation-types.index'));

    $this->assertSoftDeleted($type);
    expect($type->fresh()->name)->toBe('Staff rooms')
        ->and($quotation->fresh()->type->name)->toBe('Staff rooms')
        ->and($quotation->fresh()->content_html)->toContain('Bluewave Logistics');
});

test('keeps a company’s types and quotations from another company', function () {
    $theirs = Quotation::factory()->create();
    $send = QuotationSend::factory()->create(['quotation_id' => $theirs->id]);
    Storage::disk('local')->put($send->pdf_path, '%PDF-1.4');

    $this->actingAs($this->admin)->get(route('quotation-types.edit', $theirs->quotation_type_id))->assertNotFound();
    $this->actingAs($this->admin)->put(route('quotation-types.update', $theirs->quotation_type_id), ['name' => 'Taken', 'template_html' => '<p>x</p>'])->assertNotFound();
    $this->actingAs($this->admin)->delete(route('quotation-types.destroy', $theirs->quotation_type_id))->assertNotFound();
    $this->actingAs($this->admin)->get(route('quotations.create', ['type' => $theirs->quotation_type_id]))->assertInertia(fn (Assert $page) => $page->component('Quotations/Create'));
    $this->actingAs($this->admin)->get(route('quotations.show', $theirs))->assertNotFound();
    $this->actingAs($this->admin)->get(route('quotations.edit', $theirs))->assertNotFound();
    $this->actingAs($this->admin)->put(route('quotations.update', $theirs), quotationToSend())->assertNotFound();
    $this->actingAs($this->admin)->post(route('quotations.send', $theirs), quotationToSend())->assertNotFound();
    $this->actingAs($this->admin)->post(route('quotations.duplicate', $theirs))->assertNotFound();
    $this->actingAs($this->admin)->delete(route('quotations.destroy', $theirs))->assertNotFound();
    $this->actingAs($this->admin)->get(route('quotations.sends.pdf', $send))->assertNotFound();
    $this->actingAs($this->admin)->get(route('quotations.index'))->assertInertia(fn (Assert $page) => $page->has('quotations.data', 0));
    $this->actingAs($this->admin)->get(route('quotations.history'))->assertInertia(fn (Assert $page) => $page->has('sends.data', 0));
});

test('opens the editor on a type’s template, with the landlords and companies to send to', function () {
    $this->travelTo('2026-12-16 10:00:00');
    $type = QuotationType::factory()->create(['company_id' => $this->company->id]);
    $landlord = Landlord::factory()->create(['company_id' => $this->company->id, 'name' => 'Al Suwaidi Properties']);

    $this->actingAs($this->admin)->get(route('quotations.create', ['type' => $type->id]))->assertInertia(fn (Assert $page) => $page
        ->component('Quotations/Editor')
        ->where('quotation', null)
        ->where('html', $type->template_html)
        ->where('number', 'QT-2026-0001')
        ->where('recipients.landlord.0.name', 'Al Suwaidi Properties')
        ->where('recipients.landlord.0.id', $landlord->id)
        ->has('recipients.company', 0));
});

test('saves a new quotation as a draft with the next number, and opens it in the editor', function () {
    $this->travelTo('2026-12-16 10:00:00');
    $type = QuotationType::factory()->create(['company_id' => $this->company->id]);
    Quotation::factory()->create(['company_id' => $this->company->id, 'quotation_type_id' => $type->id]);

    $response = $this->actingAs($this->admin)->post(route('quotations.store'), [
        'quotation_type_id' => $type->id,
        'name' => 'Lease offer for Building 4',
        'recipient_kind' => 'landlord',
        'recipient_name' => 'Khalid Al Suwaidi',
        'content_html' => '<p>Offer</p>',
        'then' => 'send',
    ]);

    $quotation = Quotation::query()->latest('id')->first();

    $response->assertRedirect(route('quotations.edit', ['quotation' => $quotation->id, 'send' => 1]));
    expect($quotation->only(['quotation_number', 'status', 'recipient_kind', 'recipient_name', 'created_by', 'quotation_type_id']))->toBe([
        'quotation_number' => 'QT-2026-0002',
        'status' => 'draft',
        'recipient_kind' => 'landlord',
        'recipient_name' => 'Khalid Al Suwaidi',
        'created_by' => $this->admin->id,
        'quotation_type_id' => $type->id,
    ]);
});

test('refuses a draft without a name, of another company’s type, or for another company’s landlord', function () {
    $theirType = QuotationType::factory()->create();
    $theirLandlord = Landlord::factory()->create();

    $this->actingAs($this->admin)->post(route('quotations.store'), [
        'quotation_type_id' => $theirType->id,
        'name' => '',
        'recipient_kind' => 'landlord',
        'landlord_id' => $theirLandlord->id,
        'recipient_email' => 'not-an-email',
        'content_html' => '<p>Offer</p>',
    ])->assertSessionHasErrors(['quotation_type_id', 'name', 'landlord_id', 'recipient_email']);

    expect(Quotation::count())->toBe(0);
});

test('saves changes to a quotation and keeps only the record matching who it is for', function () {
    $quotation = Quotation::factory()->create(['company_id' => $this->company->id]);
    $landlord = Landlord::factory()->create(['company_id' => $this->company->id]);

    $this->actingAs($this->admin)->put(route('quotations.update', $quotation), [
        'name' => 'Rooms for 60 staff',
        'recipient_kind' => 'company',
        'landlord_id' => $landlord->id,
        'recipient_name' => 'Bluewave Logistics',
        'content_html' => '<p>Sixty</p>',
    ])->assertRedirect(route('quotations.edit', $quotation));

    expect($quotation->fresh()->only(['name', 'landlord_id', 'content_html', 'status']))->toBe([
        'name' => 'Rooms for 60 staff',
        'landlord_id' => null,
        'content_html' => '<p>Sixty</p>',
        'status' => 'draft',
    ]);
});

test('sends a quotation by email with its PDF, and keeps it as it went out', function () {
    $quotation = Quotation::factory()->create(['company_id' => $this->company->id]);

    $response = $this->actingAs($this->admin)->post(route('quotations.send', $quotation), quotationToSend());

    $send = QuotationSend::sole();
    $response->assertRedirect(route('quotations.show', ['quotation' => $quotation->id, 'sent' => $send->id]));
    Storage::disk('local')->assertExists($send->pdf_path);
    expect($send->pageImagePaths())->toBe([QuotationSend::pageImageFolder($send->pdf_path).'/page-01.jpg', QuotationSend::pageImageFolder($send->pdf_path).'/page-02.jpg'])
        ->and($quotation->fresh()->status)->toBe('sent')
        ->and($quotation->fresh()->last_sent_at)->not->toBeNull()
        ->and($send->only(['company_id', 'sent_by', 'recipient_name', 'recipient_email', 'recipient_phone', 'by_email', 'by_whatsapp', 'pages', 'snapshot_html']))->toBe([
            'company_id' => $this->company->id,
            'sent_by' => $this->admin->id,
            'recipient_name' => 'Bluewave Logistics',
            'recipient_email' => 'daniel@bluewave.example',
            'recipient_phone' => null,
            'by_email' => true,
            'by_whatsapp' => false,
            'pages' => 2,
            'snapshot_html' => '<!DOCTYPE html><html><head></head><body><h1>Rooms for Bluewave</h1></body></html>',
        ]);
    Mail::assertSent(QuotationMail::class, fn (QuotationMail $mail) => $mail->hasTo('daniel@bluewave.example')
        && $mail->hasReplyTo($this->admin->email)
        && $mail->hasSubject('Rooms for 40 staff · Horizon Camps')
        && str_contains($mail->render(), route('quotations.public', $send->token)));
});

test('emails the quotation alone, with its link under it and the PDF attached, adding no words of its own', function () {
    $quotation = Quotation::factory()->sent()->create(['company_id' => $this->company->id, 'quotation_number' => 'QT-2026-0007']);
    $send = QuotationSend::factory()->create(['quotation_id' => $quotation->id, 'name' => 'Rooms & shops', 'message' => 'Dear <b>Daniel</b>', 'sent_by' => $this->admin->id, 'pages' => 2]);
    Storage::disk('local')->put($send->pdf_path, '%PDF-1.4');
    Storage::disk('local')->put(QuotationSend::pageImageFolder($send->pdf_path).'/page-01.jpg', 'first page');
    Storage::disk('local')->put(QuotationSend::pageImageFolder($send->pdf_path).'/page-02.jpg', 'second page');

    $mail = new QuotationMail($send);

    $mail->assertHasAttachment(Attachment::fromStorageDisk('local', $send->pdf_path)->as('QT-2026-0007-rooms-shops.pdf')->withMime('application/pdf'));
    $mail->assertSeeInOrderInHtml(['data:image/jpeg;base64,'.base64_encode('first page'), 'data:image/jpeg;base64,'.base64_encode('second page'), 'Open as PDF', route('quotations.public', $send->token)], false);
    $mail->assertSeeInHtml('alt="Rooms &amp; shops"', false);
    $mail->assertDontSeeInHtml('Daniel');
    $mail->assertDontSeeInHtml('QT-2026-0007');
    $mail->assertDontSeeInHtml('Horizon Camps');
    $mail->assertSeeInText(route('quotations.public', $send->token));
    $mail->assertDontSeeInText('Daniel');
});

test('sends a quotation by WhatsApp as a link that opens the chat with the PDF’s link written', function () {
    $quotation = Quotation::factory()->create(['company_id' => $this->company->id]);

    $this->actingAs($this->admin)->post(route('quotations.send', $quotation), quotationToSend(['by_email' => false, 'by_whatsapp' => true, 'message' => 'Our quotation']));

    $send = QuotationSend::sole();
    expect($send->recipient_phone)->toBe('+971 50 123 4567')
        ->and($send->recipient_email)->toBeNull()
        ->and($send->pageImagePaths())->toBe([])
        ->and($send->whatsappUrl())->toBe('https://wa.me/971501234567?text='.rawurlencode("Our quotation\n\n".route('quotations.public', $send->token)));
    Mail::assertNothingSent();
});

test('refuses to send without a way to send it, a reachable recipient or the PDF', function (array $changes, string $error) {
    $quotation = Quotation::factory()->create(['company_id' => $this->company->id]);

    $this->actingAs($this->admin)->post(route('quotations.send', $quotation), quotationToSend($changes))->assertSessionHasErrors($error);

    expect(QuotationSend::count())->toBe(0)
        ->and($quotation->fresh()->status)->toBe('draft');
    Mail::assertNothingSent();
})->with([
    'no way chosen' => [['by_email' => false, 'by_whatsapp' => false], 'by_email'],
    'email without an address' => [['recipient_email' => ''], 'recipient_email'],
    'WhatsApp without a number' => [['by_whatsapp' => true, 'recipient_phone' => ''], 'recipient_phone'],
    'WhatsApp number without its country code' => [['by_whatsapp' => true, 'recipient_phone' => '050 123 4567'], 'recipient_phone'],
    'nobody named' => [['recipient_name' => ''], 'recipient_name'],
    'email without the quotation to show in it' => [['page_images' => []], 'page_images'],
    'email with a page that is not a picture' => [['page_images' => [UploadedFile::fake()->create('page.html', 4, 'text/html')]], 'page_images.0'],
    'no PDF' => [['pdf' => null], 'pdf'],
    'a file that is not a PDF' => [['pdf' => UploadedFile::fake()->image('page.jpg')], 'pdf'],
]);

test('keeps nothing when the email cannot be sent', function () {
    $quotation = Quotation::factory()->create(['company_id' => $this->company->id]);
    Mail::shouldReceive('to->send')->andThrow(new TransportException('Connection refused'));

    $this->actingAs($this->admin)->post(route('quotations.send', $quotation), quotationToSend())->assertSessionHasErrors('recipient_email');

    expect(QuotationSend::count())->toBe(0)
        ->and($quotation->fresh()->status)->toBe('draft')
        ->and(Storage::disk('local')->allFiles())->toBe([]);
});

test('keeps what went out unchanged when the quotation is changed and sent again', function () {
    $quotation = Quotation::factory()->create(['company_id' => $this->company->id]);

    $this->actingAs($this->admin)->post(route('quotations.send', $quotation), quotationToSend(['content_html' => '<p>First offer</p>']));
    $this->actingAs($this->admin)->put(route('quotations.update', $quotation), ['name' => 'Rooms for 40 staff', 'recipient_kind' => 'company', 'content_html' => '<p>Being changed</p>']);
    $this->actingAs($this->admin)->post(route('quotations.send', $quotation), quotationToSend(['content_html' => '<p>Second offer</p>']));

    expect($quotation->sends()->pluck('snapshot_html')->all())->toBe(['<p>Second offer</p>', '<p>First offer</p>'])
        ->and($quotation->fresh()->content_html)->toBe('<p>Second offer</p>');
    $this->actingAs($this->admin)->get(route('quotations.show', $quotation))->assertInertia(fn (Assert $page) => $page
        ->component('Quotations/Show')
        ->has('sends', 2)
        ->where('preview.html', '<p>Second offer</p>')
        ->where('quotation.hasUnsentChanges', false));
});

test('shows the customer the PDF from their link without signing in, and counts it', function () {
    $send = QuotationSend::factory()->create();
    Storage::disk('local')->put($send->pdf_path, '%PDF-1.4 quotation');

    $this->get(route('quotations.public', $send->token))->assertOk()->assertHeader('Content-Type', 'application/pdf');
    $this->withHeader('User-Agent', 'WhatsApp/2.23.20 A')->get(route('quotations.public', $send->token))->assertOk();

    expect($send->fresh()->open_count)->toBe(1)
        ->and($send->fresh()->first_opened_at)->not->toBeNull();
});

test('answers not found for a link that matches no quotation, and asks to sign in for the app’s own copy', function () {
    $send = QuotationSend::factory()->create();

    $this->get(route('quotations.public', str_repeat('a', 40)))->assertNotFound();
    $this->get(route('quotations.sends.pdf', $send))->assertRedirect(route('login'));
});

test('deletes a draft but never a quotation that was sent', function () {
    $draft = Quotation::factory()->create(['company_id' => $this->company->id]);
    $sent = Quotation::factory()->sent()->create(['company_id' => $this->company->id]);

    $this->actingAs($this->admin)->delete(route('quotations.destroy', $draft))->assertRedirect(route('quotations.index'));
    $this->actingAs($this->admin)->delete(route('quotations.destroy', $sent))->assertSessionHasErrors('quotation');

    $this->assertSoftDeleted($draft);
    $this->assertNotSoftDeleted($sent);
});

test('copies a quotation into a new draft with its own number', function () {
    $this->travelTo('2026-12-16 10:00:00');
    $sent = Quotation::factory()->sent()->create(['company_id' => $this->company->id, 'name' => 'Rooms for 40 staff']);

    $this->actingAs($this->admin)->post(route('quotations.duplicate', $sent));

    $copy = Quotation::query()->latest('id')->first();
    expect($copy->only(['quotation_number', 'name', 'status', 'last_sent_at', 'content_html', 'created_by']))->toBe([
        'quotation_number' => 'QT-2026-0002',
        'name' => 'Copy of Rooms for 40 staff',
        'status' => 'draft',
        'last_sent_at' => null,
        'content_html' => $sent->content_html,
        'created_by' => $this->admin->id,
    ]);
});

test('keeps a picture put into a quotation for its own company only', function () {
    $response = $this->actingAs($this->admin)->post(route('quotations.images.store'), ['image' => UploadedFile::fake()->image('logo.png', 300, 120)])->assertOk();
    $url = $response->json('url');
    $stranger = User::factory()->create(['company_id' => Company::factory(), 'user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id]);

    expect(Storage::disk('local')->allFiles(QuotationSend::FOLDER."/{$this->company->id}/images"))->toHaveCount(1);
    $this->actingAs($this->admin)->get($url)->assertOk();
    $this->actingAs($stranger)->get($url)->assertNotFound();
});

test('refuses a file that is not a picture', function () {
    $this->actingAs($this->admin)
        ->postJson(route('quotations.images.store'), ['image' => UploadedFile::fake()->create('page.html', 4, 'text/html')])
        ->assertJsonValidationErrors('image');

    expect(Storage::disk('local')->allFiles())->toBe([]);
});

test('lists the company’s quotations by status and search, and everything sent in the history', function () {
    $draft = Quotation::factory()->create(['company_id' => $this->company->id, 'name' => 'Shops in Al Quoz']);
    $sent = Quotation::factory()->sent()->create(['company_id' => $this->company->id, 'name' => 'Rooms for 40 staff']);
    QuotationSend::factory()->create(['quotation_id' => $sent->id, 'recipient_name' => 'Bluewave Logistics', 'open_count' => 3]);

    $this->actingAs($this->admin)->get(route('quotations.index', ['status' => ['draft']]))->assertInertia(fn (Assert $page) => $page
        ->component('Quotations/Index')
        ->where('summary', ['total' => 2, 'drafts' => 1, 'sent' => 1, 'sentThisMonth' => 1, 'opens' => 3])
        ->has('quotations.data', 1)
        ->where('quotations.data.0.id', $draft->id));
    $this->actingAs($this->admin)->get(route('quotations.index', ['search' => 'rooms']))->assertInertia(fn (Assert $page) => $page
        ->has('quotations.data', 1)
        ->where('quotations.data.0.number', $sent->quotation_number)
        ->where('quotations.data.0.sendCount', 1)
        ->where('quotations.data.0.opens', 3));
    $this->actingAs($this->admin)->get(route('quotations.history', ['search' => 'bluewave']))->assertInertia(fn (Assert $page) => $page
        ->component('Quotations/History')
        ->has('sends.data', 1)
        ->where('sends.data.0.number', $sent->quotation_number)
        ->where('sends.data.0.openCount', 3));
});

test('keeps types and templates to those allowed to manage them', function () {
    $writer = User::factory()->create(['company_id' => $this->company->id, 'permissions' => ['quotations.view', 'quotations.create']]);
    $type = QuotationType::factory()->create(['company_id' => $this->company->id]);

    $this->actingAs($writer)->get(route('quotation-types.index'))->assertForbidden();
    $this->actingAs($writer)->post(route('quotation-types.store'), ['name' => 'Mine', 'template_html' => '<p>x</p>'])->assertForbidden();
    $this->actingAs($writer)->delete(route('quotation-types.destroy', $type))->assertForbidden();
    $this->actingAs($writer)->get(route('quotations.create', ['type' => $type->id]))->assertOk();
});

test('keeps writing and sending from someone who may only look', function () {
    $reader = User::factory()->create(['company_id' => $this->company->id, 'permissions' => ['quotations.view']]);
    $quotation = Quotation::factory()->create(['company_id' => $this->company->id]);

    $this->actingAs($reader)->get(route('quotations.show', $quotation))->assertOk();
    $this->actingAs($reader)->get(route('quotations.edit', $quotation))->assertForbidden();
    $this->actingAs($reader)->post(route('quotations.send', $quotation), quotationToSend())->assertForbidden();
    $this->actingAs($reader)->delete(route('quotations.destroy', $quotation))->assertForbidden();
});

/**
 * Meta's answers to a company connecting a number whose template
 * "quotation" is approved, with a document on top and two blanks.
 *
 * @param  array<string, mixed>  $template
 */
function fakeMetaChecks(array $template = []): void
{
    Http::fake([
        'graph.facebook.com/*/106540352242922?*' => Http::response(['display_phone_number' => '+971 4 555 0100', 'verified_name' => 'Horizon Camps', 'id' => '106540352242922']),
        'graph.facebook.com/*/102290129340398/message_templates*' => Http::response(['data' => [[
            'name' => 'quotation',
            'language' => 'en',
            'status' => 'APPROVED',
            'components' => [
                ['type' => 'HEADER', 'format' => 'DOCUMENT'],
                ['type' => 'BODY', 'text' => 'Hello {{1}}, please find attached our quotation {{2}}. Thank you.'],
            ],
            ...$template,
        ]]]),
    ]);
}

/**
 * What the Connect WhatsApp page posts.
 *
 * @param  array<string, mixed>  $changes
 * @return array<string, mixed>
 */
function whatsappDetails(array $changes = []): array
{
    return ['phone_number_id' => '106540352242922', 'business_account_id' => '102290129340398', 'access_token' => 'EAAG-secret-token', 'template_name' => 'quotation', ...$changes];
}

test('connects a company’s WhatsApp number once Meta confirms it, keeping the token encrypted and to itself', function () {
    Http::preventStrayRequests();
    fakeMetaChecks();

    $this->actingAs($this->admin)->put(route('quotation-whatsapp.update'), whatsappDetails())->assertRedirect(route('quotation-whatsapp.edit'));

    $account = WhatsappAccount::sole();
    expect($account->only(['company_id', 'template_language', 'template_variables', 'display_phone_number', 'verified_name', 'access_token']))->toBe([
        'company_id' => $this->company->id,
        'template_language' => 'en',
        'template_variables' => ['1', '2'],
        'display_phone_number' => '+971 4 555 0100',
        'verified_name' => 'Horizon Camps',
        'access_token' => 'EAAG-secret-token',
    ])->and($account->getRawOriginal('access_token'))->not->toContain('EAAG-secret-token');
    Http::assertSent(fn (Request $request) => $request->hasHeader('Authorization', 'Bearer EAAG-secret-token'));
    $this->actingAs($this->admin)->get(route('quotation-whatsapp.edit'))->assertInertia(fn (Assert $page) => $page
        ->component('Quotations/Whatsapp')
        ->where('account.display_phone_number', '+971 4 555 0100')
        ->where('account.variableCount', 2)
        ->missing('account.access_token'));
});

test('keeps the saved token when a connected number’s details are changed without a new one', function () {
    Http::preventStrayRequests();
    fakeMetaChecks();
    WhatsappAccount::factory()->create(['company_id' => $this->company->id, 'access_token' => 'EAAG-first-token']);

    $this->actingAs($this->admin)->put(route('quotation-whatsapp.update'), whatsappDetails(['access_token' => '']))->assertSessionHasNoErrors();

    expect(WhatsappAccount::sole()->access_token)->toBe('EAAG-first-token');
});

test('refuses to connect a number Meta does not confirm', function (array $changes, array $answers, string $error) {
    Http::preventStrayRequests();
    Http::fake(collect($answers)->map(fn (array $answer) => Http::response($answer['body'], $answer['status'] ?? 200))->all());
    fakeMetaChecks();

    $this->actingAs($this->admin)->put(route('quotation-whatsapp.update'), whatsappDetails($changes))->assertSessionHasErrors($error);

    expect(WhatsappAccount::count())->toBe(0);
})->with([
    'no token' => [['access_token' => ''], [], 'access_token'],
    'an id that is not digits' => [['phone_number_id' => '+971 50 123 4567'], [], 'phone_number_id'],
    'a token Meta refuses' => [[], ['graph.facebook.com/*/106540352242922?*' => ['body' => ['error' => ['message' => 'Invalid OAuth access token.', 'code' => 190]], 'status' => 401]], 'phone_number_id'],
    'a template that does not exist' => [[], ['graph.facebook.com/*/message_templates*' => ['body' => ['data' => []]]], 'template_name'],
    'a template Meta has not approved' => [[], ['graph.facebook.com/*/message_templates*' => ['body' => ['data' => [['name' => 'quotation', 'language' => 'en', 'status' => 'PENDING', 'components' => []]]]]], 'template_name'],
    'a template that cannot carry a PDF' => [[], ['graph.facebook.com/*/message_templates*' => ['body' => ['data' => [['name' => 'quotation', 'language' => 'en', 'status' => 'APPROVED', 'components' => [['type' => 'BODY', 'text' => 'Hello {{1}}']]]]]]], 'template_name'],
    'a template with too many blanks' => [[], ['graph.facebook.com/*/message_templates*' => ['body' => ['data' => [['name' => 'quotation', 'language' => 'en', 'status' => 'APPROVED', 'components' => [['type' => 'HEADER', 'format' => 'DOCUMENT'], ['type' => 'BODY', 'text' => '{{1}} {{2}} {{3}}']]]]]]], 'template_name'],
    'a template in several languages, none chosen' => [[], ['graph.facebook.com/*/message_templates*' => ['body' => ['data' => [
        ['name' => 'quotation', 'language' => 'en', 'status' => 'APPROVED', 'components' => [['type' => 'HEADER', 'format' => 'DOCUMENT']]],
        ['name' => 'quotation', 'language' => 'ar', 'status' => 'APPROVED', 'components' => [['type' => 'HEADER', 'format' => 'DOCUMENT']]],
    ]]]], 'template_language'],
]);

test('keeps connecting WhatsApp to those allowed, and disconnects it', function () {
    $writer = User::factory()->create(['company_id' => $this->company->id, 'permissions' => ['quotations.view', 'quotations.create', 'quotations.types']]);
    WhatsappAccount::factory()->create(['company_id' => $this->company->id]);
    $theirs = WhatsappAccount::factory()->create();

    $this->actingAs($writer)->get(route('quotation-whatsapp.edit'))->assertForbidden();
    $this->actingAs($writer)->put(route('quotation-whatsapp.update'), whatsappDetails())->assertForbidden();
    $this->actingAs($writer)->delete(route('quotation-whatsapp.destroy'))->assertForbidden();
    $this->actingAs($this->admin)->delete(route('quotation-whatsapp.destroy'))->assertRedirect(route('quotation-whatsapp.edit'));

    expect(WhatsappAccount::query()->pluck('id')->all())->toBe([$theirs->id]);
});

test('sends the PDF into the customer’s WhatsApp chat from the company’s connected number', function () {
    Http::preventStrayRequests();
    Http::fake([
        'graph.facebook.com/*/106540352242922/media' => Http::response(['id' => 'media-77']),
        'graph.facebook.com/*/106540352242922/messages' => Http::response(['messaging_product' => 'whatsapp', 'messages' => [['id' => 'wamid.ABC123']]]),
    ]);
    WhatsappAccount::factory()->create(['company_id' => $this->company->id]);
    $quotation = Quotation::factory()->create(['company_id' => $this->company->id, 'quotation_number' => 'QT-2026-0009']);

    $this->actingAs($this->admin)->post(route('quotations.send', $quotation), quotationToSend(['by_email' => false, 'by_whatsapp' => true]))->assertSessionHasNoErrors();

    $send = QuotationSend::sole();
    expect($send->whatsapp_message_id)->toBe('wamid.ABC123')
        ->and($send->whatsappUrl())->toBeNull()
        ->and($quotation->fresh()->status)->toBe('sent');
    Http::assertSent(fn (Request $request) => str_ends_with($request->url(), '/106540352242922/media')
        && $request->hasHeader('Authorization', 'Bearer EAAG-test-token')
        && $request->isMultipart());
    Http::assertSent(fn (Request $request) => str_ends_with($request->url(), '/106540352242922/messages') && $request->data() === [
        'messaging_product' => 'whatsapp',
        'recipient_type' => 'individual',
        'to' => '971501234567',
        'type' => 'template',
        'template' => [
            'name' => 'quotation',
            'language' => ['code' => 'en'],
            'components' => [
                ['type' => 'header', 'parameters' => [['type' => 'document', 'document' => ['id' => 'media-77', 'filename' => 'QT-2026-0009-rooms-for-40-staff.pdf']]]],
                ['type' => 'body', 'parameters' => [['type' => 'text', 'text' => 'Bluewave Logistics'], ['type' => 'text', 'text' => 'QT-2026-0009']]],
            ],
        ],
    ]);
});

test('keeps nothing when WhatsApp refuses the quotation, and says why', function () {
    Http::preventStrayRequests();
    Http::fake([
        'graph.facebook.com/*/media' => Http::response(['id' => 'media-77']),
        'graph.facebook.com/*/messages' => Http::response(['error' => ['message' => '(#131026) Message undeliverable', 'error_data' => ['details' => 'The number is not on WhatsApp.']]], 400),
    ]);
    WhatsappAccount::factory()->create(['company_id' => $this->company->id]);
    $quotation = Quotation::factory()->create(['company_id' => $this->company->id]);

    $this->actingAs($this->admin)->post(route('quotations.send', $quotation), quotationToSend(['by_whatsapp' => true]))
        ->assertSessionHasErrors(['recipient_phone' => 'WhatsApp did not send it, so nothing was sent: The number is not on WhatsApp.']);

    expect(QuotationSend::count())->toBe(0)
        ->and($quotation->fresh()->status)->toBe('draft')
        ->and(Storage::disk('local')->allFiles())->toBe([]);
    Mail::assertNothingSent();
});

test('keeps a quotation that went on WhatsApp when its email then fails, and says the email did not go', function () {
    Http::preventStrayRequests();
    Http::fake([
        'graph.facebook.com/*/media' => Http::response(['id' => 'media-77']),
        'graph.facebook.com/*/messages' => Http::response(['messages' => [['id' => 'wamid.ABC123']]]),
    ]);
    Mail::shouldReceive('to->send')->andThrow(new TransportException('Connection refused'));
    WhatsappAccount::factory()->create(['company_id' => $this->company->id]);
    $quotation = Quotation::factory()->create(['company_id' => $this->company->id]);

    $response = $this->actingAs($this->admin)->post(route('quotations.send', $quotation), quotationToSend(['by_whatsapp' => true]));

    $send = QuotationSend::sole();
    $response->assertRedirect(route('quotations.show', ['quotation' => $quotation->id, 'sent' => $send->id]))->assertSessionHasErrors('email');
    expect($send->only(['by_whatsapp', 'by_email', 'recipient_email', 'whatsapp_message_id']))->toBe(['by_whatsapp' => true, 'by_email' => false, 'recipient_email' => null, 'whatsapp_message_id' => 'wamid.ABC123'])
        ->and($send->pageImagePaths())->toBe([]);
    Storage::disk('local')->assertExists($send->pdf_path);
});
